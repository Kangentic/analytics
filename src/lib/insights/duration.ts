/** A length of time in its two largest units: 3m 20s, 1h 2m, 1d 1h. */
export function formatDuration(seconds: number) {
  const total = Math.round(seconds);
  const [days, hours, minutes] = [
    Math.floor(total / 86400),
    Math.floor((total % 86400) / 3600),
    Math.floor((total % 3600) / 60),
  ];
  const parts = days
    ? [`${days}d`, hours && `${hours}h`]
    : hours
      ? [`${hours}h`, minutes && `${minutes}m`]
      : minutes
        ? [`${minutes}m`, minutes < 10 && total % 60 && `${total % 60}s`]
        : [`${total}s`];

  return parts.filter(Boolean).join(' ');
}
