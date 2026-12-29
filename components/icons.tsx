const PATHS = {
  mic: "M9 5.5a3 3 0 0 1 6 0v5.5a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3.5",
  sun: "M12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  people: "M9 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.2 3.2 0 0 1 0 6.2M18 14.5a6 6 0 0 1 3.5 5.5",
  book: "M5 4.5A1.5 1.5 0 0 1 6.5 3H19v18H6.5A1.5 1.5 0 0 1 5 19.5zM9 8h6M9 12h6",
  chart: "M4 20h16M7 20v-7M12 20V5M17 20v-10",
  passport: "M5 3h14v18H5zM12 7.5a3 3 0 1 1 0 6 3 3 0 0 1 0-6M9 17.5h6",
  gear: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4M9 14.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4",
  sound: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11",
  down: "M12 3.5v11.5M7.5 11l4.5 4.5 4.5-4.5M4.5 20h15",
  match: "M3.5 7.5h12M12 4l3.5 3.5L12 11M20.5 16.5h-12M12 13l-3.5 3.5L12 20",
  grid: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  tag: "M3.5 12.5v-9h9l8 8-9 9zM8 8h.01",
  camera: "M4 8h3.5L9.5 5h5l2 3H20v11H4zM12 10a3.2 3.2 0 1 1 0 6.400 3.2 3.2 0 0 1 0-6.4",
  share: "M6 9.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5M18 3.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5M18 15.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5M8.200 10.800l7.600-3.600M8.200 13.200l7.600 3.600",
  clock: "M12 3.500a8.500 8.500 0 1 1 0 17 8.500 8.500 0 0 1 0-17M12 7.500V12l3 2",
  steps: "M4 19h5v-5h5V9h5V4",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
