/** The drawn icon set (design/mockups/mock.js). Decorative: the control around it has the name. */
const PATHS = {
  search: (
    <>
      <path d="M10.4 3.6c4-.2 6.9 2.7 6.8 6.6-.1 4-3 6.9-6.9 6.8-3.9 0-6.7-3-6.6-6.9.1-3.7 2.9-6.4 6.7-6.5Z" />
      <path d="M15.7 15.5 20.5 20.6" />
    </>
  ),
  moon: (
    <path d="M19.8 14.6C18.5 18.4 15 20.6 11 20.2 6.5 19.7 3.3 16 3.6 11.5 3.9 7.5 6.7 4.3 10.5 3.6 8.7 7 9 10.6 11.6 13 13.9 15.2 16.9 15.7 19.8 14.6Z" />
  ),
  sun: (
    <>
      <path d="M12.1 7.7c2.6 0 4.3 1.9 4.2 4.4 0 2.5-1.9 4.2-4.4 4.2-2.5-.1-4.3-1.9-4.2-4.4.1-2.4 1.9-4.2 4.4-4.2Z" />
      <path d="M12 2.2v2.2M12 19.7v2.1M2.3 12.1h2.1M19.6 12h2.2M5 5.2l1.6 1.5M17.4 17.5l1.6 1.5M19 5l-1.6 1.6M6.6 17.4 5 19" />
    </>
  ),
  pen: (
    <>
      <path d="M4 20.2 5.1 15.5 15.8 4.7c1.1-1 2.5-.9 3.5.1s1 2.4 0 3.4L8.6 19Z" />
      <path d="M13.7 7 17 10.3" />
    </>
  ),
};

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
