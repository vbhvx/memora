export interface NoteTemplate {
  id: string;
  name: string;
  blurb: string;
  category: 'Meetings' | 'Planning' | 'Learning' | 'Personal';
  title: string;
  /** Plain-text lines; the first is the heading line of the note. */
  lines: string[];
}

export const TEMPLATES: NoteTemplate[] = [
  { id: 'meeting', name: 'Meeting notes', blurb: 'Agenda, decisions and action items for AI to extract.', category: 'Meetings', title: 'Meeting notes', lines: ['Attendees:', 'Agenda:', 'Decisions:', 'Action items (owner, due date):'] },
  { id: 'one-on-one', name: 'One-on-one', blurb: 'A running record of check-ins.', category: 'Meetings', title: 'One-on-one', lines: ['Wins:', 'Blockers:', 'Feedback:', 'Follow-ups:'] },
  { id: 'project-plan', name: 'Project plan', blurb: 'Goal, milestones and risks.', category: 'Planning', title: 'Project plan', lines: ['Goal:', 'Milestones:', 'Risks:', 'Next steps:'] },
  { id: 'weekly-review', name: 'Weekly review', blurb: 'What happened and what is next.', category: 'Planning', title: 'Weekly review', lines: ['Highlights:', 'What slipped:', 'Priorities for next week:'] },
  { id: 'study', name: 'Study notes', blurb: 'Key ideas, questions and a summary.', category: 'Learning', title: 'Study notes', lines: ['Topic:', 'Key ideas:', 'Questions:', 'Summary:'] },
  { id: 'reading', name: 'Reading log', blurb: 'Quotes and takeaways.', category: 'Learning', title: 'Reading log', lines: ['Source:', 'Quotes:', 'Takeaways:'] },
  { id: 'journal', name: 'Daily journal', blurb: 'A short entry for today.', category: 'Personal', title: 'Journal', lines: ['Today:', 'Grateful for:', 'Tomorrow:'] },
  { id: 'checklist', name: 'To-do list', blurb: 'A plain list to turn into tasks.', category: 'Personal', title: 'To-do list', lines: ['To do:', '- ', '- ', '- '] },
];

export function templateBody(t: NoteTemplate) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return {
    title: t.title,
    content: t.lines.map((l) => `<p>${esc(l)}</p>`).join(''),
    plainText: t.lines.join('\n'),
  };
}
