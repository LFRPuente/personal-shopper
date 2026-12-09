// Today's date as YYYY-MM-DD on the device's own calendar (Mexico for the team).
// toISOString() uses UTC, which after 6 pm in Mexico is already tomorrow.
export function localDateValue(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
