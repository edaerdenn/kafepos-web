import { createTheme, type MantineColorsTuple } from '@mantine/core';

/** Kahve tonlarında ana renk (açıktan koyuya 10 ton). */
const kahve: MantineColorsTuple = [
  '#f8f1ec',
  '#ecdfd5',
  '#dabda8',
  '#c79a79',
  '#b77c51',
  '#a8693a',
  '#94572a',
  '#7a4a24',
  '#653c1d',
  '#4f2f16',
];

export const theme = createTheme({
  primaryColor: 'kahve',
  primaryShade: 7,
  colors: { kahve },
  defaultRadius: 'md',
  fontFamily: 'Inter, "Segoe UI", system-ui, -apple-system, sans-serif',
  headings: { fontFamily: 'Inter, "Segoe UI", system-ui, -apple-system, sans-serif' },
});
