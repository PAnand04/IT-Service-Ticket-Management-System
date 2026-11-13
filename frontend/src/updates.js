import { STATUS_META } from './theme';

// Plain-text version of an update, from the employee's point of view.
export function updateText(e) {
  switch (e.action) {
    case 'STATUS_CHANGED':
      return `${e.actor_name} changed the status to ${STATUS_META[e.new_value]?.label || e.new_value}`;
    case 'ASSIGNED_TO_CHANGED':
      return e.assignee_name ? `Assigned to ${e.assignee_name}` : 'Unassigned from the previous technician';
    case 'COMMENT_ADDED':
      return `${e.actor_name} commented`;
    default:
      return e.action.replaceAll('_', ' ').toLowerCase();
  }
}
