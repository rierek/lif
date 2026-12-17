import { Link, Outlet } from '@tanstack/react-router';
import { ConnectionIndicator } from '@/components/connection-indicator';
import { Surface } from '@/components/ui/surface';

export function Shell() {
  return (
    <Surface className="min-h-screen">
      <Surface level="shell" render={<nav className="flex gap-4 border-b border-border px-4 py-2" />}>
        <Link to="/items">Items</Link>
        <ConnectionIndicator />
      </Surface>
      <main className="p-4">
        <Outlet />
      </main>
    </Surface>
  );
}
