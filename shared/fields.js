// The fields a new team starts with. Each team can add and remove its own, saved with its data.
export const TEAM_FIELDS = [
  ['name', 'Team name'],
  ['institution', 'Institution'],
  ['leader', 'Team leader'],
  ['email', 'Contact email', 'email'],
];
export const MEMBER_FIELDS = [
  ['name', 'Full name'],
  ['email', 'Email', 'email'],
  ['phone', 'Phone', 'tel'],
  ['studentId', 'Student ID'],
  ['department', 'Department'],
  ['year', 'Year'],
  ['semester', 'Semester'],
  ['shirt', 'T-shirt size'],
  ['github', 'GitHub', 'url'],
  ['linkedin', 'LinkedIn', 'url'],
  ['codeforces', 'Codeforces'],
  ['discord', 'Discord'],
];

export const fieldsOf = (data) => ({ team: data?.fields?.team ?? TEAM_FIELDS, member: data?.fields?.member ?? MEMBER_FIELDS });

// "3rd year, 5th" becomes both values. Text without a clear split stays whole, so nothing is lost.
function splitYear(text) {
  const parts = text.match(/^(\d)-(\d)$/)?.slice(1) ?? text.split(/\s*[/,|]\s*|\s+-\s+/).filter(Boolean);
  const year = /\b(year|yr)\b/i;
  const semester = /\bsem/i;
  if (parts.length !== 2) return year.test(text) && !semester.test(text) ? { year: text } : { semester: text };
  const swapped = semester.test(parts[0]) || (year.test(parts[1]) && !year.test(parts[0]));
  return swapped ? { year: parts[1], semester: parts[0] } : { year: parts[0], semester: parts[1] };
}

// Year and semester were first one field, saved as "semester". This turns such data into the two fields.
export function upgrade(data) {
  const saved = data.fields?.member;
  const at = saved ? saved.findIndex(([key, label]) => key === 'semester' && label === 'Year/semester') : 0;
  if (at < 0 || saved?.some(([, label]) => /^(year|semester)$/i.test(label))) return data;
  const members = data.members.map(({ semester, ...rest }) => (semester ? { ...rest, ...splitYear(semester) } : rest));
  if (!saved) return { ...data, members };
  const two = MEMBER_FIELDS.filter(([key]) => key === 'year' || key === 'semester');
  return { ...data, members, fields: { ...data.fields, member: saved.toSpliced(at, 1, ...two) } };
}
