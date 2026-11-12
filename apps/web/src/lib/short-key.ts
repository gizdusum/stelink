/** GABCD…WXYZ1. Kept apart from the client wallet module so server components can use it. */
export function shortKeyServer(publicKey: string): string {
  return `${publicKey.slice(0, 5)}…${publicKey.slice(-5)}`;
}
