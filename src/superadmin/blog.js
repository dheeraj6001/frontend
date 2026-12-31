// A post's public address, or '' when the institute has no public site (none set, or a local one).
export const postUrl = (site, slug) =>
  site && slug && !/localhost|127\.0\.0\.1|\.local(:|$)/.test(site) ? `https://${site}/blog/${encodeURIComponent(slug)}` : ''
