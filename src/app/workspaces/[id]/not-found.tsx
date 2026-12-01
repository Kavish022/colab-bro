import WorkspaceUnavailable from "@/components/workspace/WorkspaceUnavailable";

export default function WorkspaceNotFound() {
  return (
    <>
      <link rel="preload" href="/fonts/inter-latin-variable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      <link rel="preload" href="/fonts/manrope-latin-variable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      <WorkspaceUnavailable />
    </>
  );
}
