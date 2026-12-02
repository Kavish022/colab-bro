import assert from "node:assert/strict";
import { build } from "esbuild";
import { pathToFileURL } from "node:url";

// Uses a supplied Playwright installation, like the authentication browser checks.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");
const workspaceId = "22222222-2222-4222-8222-222222222222";
const taskId = "33333333-3333-4333-8333-333333333333";
const user = { id: "11111111-1111-4111-8111-111111111111", name: "Alex", email: "alex@example.test", color: "#2563eb" };
const result = await build({
  stdin: { contents: `
    import React, {useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {TasksPanel} from './src/components/workspace/ToolkitPanels';
    function Preview() {
      const [tasks, setTasks] = useState([]);
      const [canEdit, setCanEdit] = useState(true);
      window.__setCanEdit = setCanEdit;
      return <TasksPanel workspaceId="${workspaceId}" tasks={tasks}
        members={[{userId: '${user.id}', user: ${JSON.stringify(user)}}]} canEdit={canEdit}
        onSaved={task => setTasks(previous => [task, ...previous.filter(item => item.id !== task.id)])}/>;
    }
    createRoot(document.getElementById('root')).render(<Preview/>);
  `, loader: "tsx", resolveDir: process.cwd() },
  bundle: true, write: false, format: "iife", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "unused-panel-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(next\/link|@\/components\/Editor|@\/lib\/supabase\/client|@\/lib\/yjs\/supabase-provider)$/ }, ({ path }) => ({ path, namespace: "preview" }));
    builder.onLoad({ filter: /.*/, namespace: "preview" }, () => ({ contents: "export default function Unused(){return null} export function uploadFileToSignedUrl(){} export class SupabaseYjsProvider{}" }));
  } }],
});

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const calls = [];
  let failure = null;
  let task = null;
  let held = null;
  let release = null;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (new URL(request.url()).pathname.endsWith("/tasks")) {
      const body = request.postDataJSON();
      calls.push({ method: request.method(), body });
      if (held) await new Promise(resolve => { release = resolve; held(); });
      if (failure === "network") return route.abort("failed");
      if (failure) return route.fulfill({ status: failure, json: { error: "Task could not be saved by the server." } });
      task = { ...task, ...body, id: taskId, status: body.status ?? "TODO", priority: body.priority ?? "MEDIUM", creator: user, assignee: body.assigneeId ? user : null };
      return route.fulfill({ status: request.method() === "POST" ? 201 : 200, json: { task } });
    }
    return route.fulfill({ contentType: "text/html", body: '<!doctype html><html><body><div id="root"></div></body></html>' });
  });
  await page.goto("http://tasks-board.test/preview");
  await page.addScriptTag({ content: result.outputFiles[0].text });
  const title = page.getByRole("textbox", { name: "Task title" });
  const add = page.getByRole("button", { name: "Add Task", exact: true });
  const alert = page.getByRole("alert");

  await add.click();
  await page.getByText("Enter a task title.", { exact: true }).waitFor();
  await title.fill("   ");
  await title.press("Enter");
  await page.getByText("Enter a task title.", { exact: true }).waitFor();
  assert.equal(calls.length, 0);
  assert.equal(await title.getAttribute("maxlength"), "160");
  console.log("PASS Empty and whitespace titles show validation without sending a request.");

  await title.fill("  Plan release  ");
  for (const [status, message] of [[400, "Task could not be saved"], [401, "session has expired"], [403, "do not have permission"], [500, "Task could not be saved"], ["network", "Unable to reach the server"]]) {
    failure = status;
    await add.click();
    await alert.filter({ hasText: message }).waitFor();
    assert.equal(await title.inputValue(), "  Plan release  ");
    assert.equal(await add.isEnabled(), true);
    assert.equal(calls.at(-1).body.assigneeId, null);
  }
  console.log("PASS Validation, expired session, permission, server, and network failures preserve the draft and allow retry.");

  failure = null;
  const started = new Promise(resolve => { held = resolve; });
  await add.click();
  await started;
  assert.equal(await add.isDisabled(), true);
  assert.equal(await title.isDisabled(), true);
  held = null;
  release();
  await page.getByRole("status").filter({ hasText: "Task added." }).waitFor();
  await page.getByText("Plan release", { exact: true }).waitFor();
  assert.equal(await title.inputValue(), "");
  assert.equal(task.title, "Plan release");
  assert.equal(task.status, "TODO");
  console.log("PASS A successful retry immediately displays the task and clears the draft; saving disables duplicate submission.");

  const status = page.getByRole("combobox", { name: "Status for Plan release" });
  failure = 500;
  await status.click();
  await page.getByRole("option", { name: "Done", exact: true }).click();
  await alert.filter({ hasText: "Task could not be saved" }).waitFor();
  assert.match(await status.innerText(), /To Do/);
  failure = null;
  await status.click();
  await page.getByRole("option", { name: "Done", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Task status updated." }).waitFor();
  assert.match(await status.innerText(), /Done/);
  console.log("PASS Failed status changes keep the saved status; successful retries immediately move the task.");

  await page.evaluate(() => window.__setCanEdit(false));
  await page.getByText("You can view tasks.", { exact: false }).waitFor();
  assert.equal(await add.count(), 0);
  assert.equal(await status.count(), 0);
  console.log("PASS Read-only users see a permission explanation and no mutation controls.");
} finally {
  await browser.close();
}
