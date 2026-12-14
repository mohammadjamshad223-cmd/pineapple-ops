/** Re-mounts on every navigation, so each screen slides in. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter space-y-4">{children}</div>;
}
