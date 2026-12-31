export const STANDARD_TURNAROUND_DAYS = 2;
export const EXPRESS_TURNAROUND_DAYS = 0;

export function formatLocalDate(baseDate = new Date(), offsetDays = 0) {
  const date = new Date(baseDate.getTime());
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function calculatePickupDate(baseDate = new Date(), express = false) {
  const turnaroundDays = express ? EXPRESS_TURNAROUND_DAYS : STANDARD_TURNAROUND_DAYS;
  return formatLocalDate(baseDate, turnaroundDays);
}
