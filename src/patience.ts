const moods = [
  { emoji: '😊', label: 'Happy' },
  { emoji: '🙂', label: 'Calm' },
  { emoji: '😐', label: 'Impatient' },
  { emoji: '😠', label: 'Angry' },
] as const;

export function patienceMood(remaining: number, patience: number) {
  const fraction = Math.max(0, Math.min(1, remaining / patience));
  return moods[Math.min(moods.length - 1, Math.floor((1 - fraction) * moods.length))];
}
