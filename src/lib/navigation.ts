/** Highlight a section on its index and detail pages, but home only at /. */
export function isNavigationActive(pathname: string, sectionPath: string) {
  return pathname === sectionPath || (sectionPath !== "/" && pathname.startsWith(`${sectionPath}/`));
}