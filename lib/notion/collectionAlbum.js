const unwrap = entry => entry?.value?.value || entry?.value || entry

function hasImageSource(block) {
  return (
    block?.type === 'image' &&
    Boolean(block.properties?.source?.[0]?.[0] || block.format?.display_source)
  )
}

// A missing view record is common for new Notion database view formats.
// Only infer a photo gallery when the actual query includes a page with an
// image in its content, not just because the database has page records.
export function hasAlbumRows(recordMap, rowIds) {
  return rowIds.some(id => {
    const row = unwrap(recordMap.block?.[id])
    return (
      row?.type === 'page' &&
      (row.content || []).some(childId =>
        hasImageSource(unwrap(recordMap.block?.[childId]))
      )
    )
  })
}

// The same uploaded image has a stable attachment reference and a temporary
// signed file URL. On standalone collection entries prefer the stable image
// endpoint used by the parent gallery (the signed URLs can fail in browsers).
export function getAlbumImageSource(img, block) {
  const source =
    block?.properties?.source?.[0]?.[0] || block?.format?.display_source
  if (
    block?.type !== 'image' ||
    typeof source !== 'string' ||
    !source.startsWith('attachment:')
  )
    return img
  try {
    const url = new URL(img)
    if (
      ['file.notion.com', 'file.notion.so'].includes(url.hostname) &&
      url.searchParams.has('signature')
    )
      return source
  } catch {
    // Already a stable attachment or another relative source.
  }
  return img
}

export function isCollectionAlbumPage(post) {
  if (post?.type !== 'page') return false
  const recordMap = post.blockMap
  const page = unwrap(recordMap?.block?.[post.id])
  return Boolean(
    page?.parent_id &&
    recordMap?.collection?.[page.parent_id] &&
    hasAlbumRows(recordMap, [post.id])
  )
}
