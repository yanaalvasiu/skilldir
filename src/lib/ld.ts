/** BreadcrumbList from [name, path] pairs. */
export const breadcrumbs = (site: URL | undefined, ...items: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: new URL(path, site).href })),
});

/** ItemList from the rows a list page shows. */
export const itemList = (site: URL | undefined, items: { name: string; href: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  itemListElement: items.map((i, n) => ({ '@type': 'ListItem', position: n + 1, name: i.name, url: new URL(i.href, site).href })),
});
