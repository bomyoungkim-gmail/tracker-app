export function secondsToHm(seconds: number): { hours: number; minutes: number } {
  return { hours: Math.floor(seconds / 3600), minutes: Math.floor((seconds % 3600) / 60) };
}

export function formatDuration(seconds: number): string {
  const { hours, minutes } = secondsToHm(seconds);
  return `${hours}h ${minutes}min`;
}

export function formatHours(seconds: number): string {
  return (seconds / 3600).toFixed(1) + "h";
}
