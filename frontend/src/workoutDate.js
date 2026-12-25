// Use the same calendar day as the API, including around midnight on the host.
const formatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kathmandu", year: "numeric", month: "2-digit", day: "2-digit",
});

export const workoutToday = () => formatter.format(new Date());
