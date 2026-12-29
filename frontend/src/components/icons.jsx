import { CircleUser, House, ListChecks, MessageSquare, Users } from 'lucide-react';

// Icons that design/structure.json may name. From lucide.dev; add a line to use another.
export const ICONS = { house: House, 'list-checks': ListChecks, users: Users, 'message-square': MessageSquare, 'circle-user': CircleUser };

export function Icon({ name }) {
  const Shape = ICONS[name];
  return <Shape aria-hidden="true" className="icon" />;
}
