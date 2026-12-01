/** SQL for a user's display name: first and last name, the email when both are empty. `alias` is a joined `users` row. */
export const personName = (alias: string) =>
  `coalesce(nullif(trim(${alias}.first_name || ' ' || ${alias}.last_name), ''), ${alias}.email)`;
