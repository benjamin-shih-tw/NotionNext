import { hasAlbumRows } from '@/lib/notion/collectionAlbum'
import { galleryVisibilityClassName } from '@/lib/notion/galleryVisibilityClassName'
import { getTextContent } from 'notion-utils'
import { useState } from 'react'
import { NotionRenderer } from 'react-notion-x'
import { Collection } from 'react-notion-x/build/third-party/collection'

const nativeViewTypes = new Set(['table', 'gallery', 'list', 'board'])
const unwrap = entry => entry?.value?.value || entry?.value || entry

function NativeCollection(props) {
  const collectionView = props.block?.view_ids
    ?.map(viewId => unwrap(props.ctx?.recordMap?.collection_view?.[viewId]))
    .find(view => view?.type === 'gallery')
  const className = galleryVisibilityClassName(collectionView)

  if (!className) return <Collection {...props} />

  return (
    <div className={className}>
      <Collection {...props} />
    </div>
  )
}

// Notion can return a valid collection query without the corresponding view
// record (e.g. Feed views). Never fall back to all pages of a collection: the
// query's IDs are the authoritative, filtered and sorted result for this view.
function getCollectionViews(block, recordMap) {
  const collectionId =
    block?.collection_id || block?.format?.collection_pointer?.id
  if (!collectionId || !recordMap?.collection?.[collectionId]) return []

  return (block.view_ids || []).flatMap(id => {
    const view = unwrap(recordMap.collection_view?.[id])
    const query = recordMap.collection_query?.[collectionId]?.[id]
    const result =
      query?.collection_group_results ||
      query?.reducerResults?.collection_group_results
    const rowIds = result?.blockIds
    if (nativeViewTypes.has(view?.type) && query) {
      return [{ id, view, native: true }]
    }
    if (!Array.isArray(rowIds)) return []
    if (!view?.type && hasAlbumRows(recordMap, rowIds)) {
      return {
        id,
        native: true,
        inferredGallery: true,
        rowIds,
        collectionId,
        view: {
          id,
          type: 'gallery',
          name: 'Gallery',
          format: {
            gallery_cover: { type: 'page_content_first' },
            gallery_cover_size: 'medium',
            gallery_properties: [{ property: 'title', visible: true }]
          }
        }
      }
    }
    return [{ id, view, native: false, rowIds }]
  })
}

function FeedCollection({ block, ctx, view, rowIds, className }) {
  const { recordMap } = ctx
  const collectionId =
    block.collection_id || block.format?.collection_pointer?.id
  const collection = unwrap(recordMap.collection[collectionId])
  const title = getTextContent(collection?.name || [])
  const showTitle =
    block.format?.hide_inline_collection_name !== true &&
    view?.format?.hide_linked_collection_name !== true
  const rows = [...new Set(rowIds)]
    .map(id => unwrap(recordMap.block?.[id]))
    .filter(row => row?.type === 'page')

  return (
    <div
      className={['notion-collection', 'notion-collection-feed', className]
        .filter(Boolean)
        .join(' ')}
    >
      {showTitle && title && (
        <div className='notion-collection-header'>
          <div className='notion-collection-header-title'>{title}</div>
        </div>
      )}
      {!rows.length && <p className='text-sm opacity-60'>No entries</p>}
      {rows.map(row => (
        <article
          key={row.id}
          className='notion-feed-card min-w-0 w-full rounded-lg border border-gray-200 dark:border-gray-700 p-4 sm:p-5 mb-4'
        >
          <h3 className='notion-feed-title text-xl font-semibold mb-3'>
            {getTextContent(row.properties?.title || []) || 'Untitled'}
          </h3>
          {(row.content || [])
            .filter(id => recordMap.block?.[id])
            .map(id => (
              <NotionRenderer
                key={id}
                blockId={id}
                level={1}
                recordMap={recordMap}
                components={ctx.components}
                mapPageUrl={ctx.mapPageUrl}
                mapImageUrl={ctx.mapImageUrl}
                darkMode={ctx.darkMode}
                fullPage={false}
              />
            ))}
        </article>
      ))}
    </div>
  )
}

// React-notion-x needs a view record to render its native gallery. Supply a
// local record only for the inferred view, without mutating the parent map.
function getViewContext(ctx, selected) {
  if (!selected.inferredGallery) return ctx
  const { recordMap } = ctx
  const { id, collectionId, view, rowIds } = selected
  return {
    ...ctx,
    recordMap: {
      ...recordMap,
      collection_view: {
        ...recordMap.collection_view,
        [id]: { value: view }
      },
      collection_query: {
        ...recordMap.collection_query,
        [collectionId]: {
          ...recordMap.collection_query[collectionId],
          [id]: {
            collection_group_results: { blockIds: [...new Set(rowIds)] }
          }
        }
      }
    }
  }
}

function CompatibleCollection({ views, ...props }) {
  const [selectedId, setSelectedId] = useState(views[0].id)
  const selected = views.find(view => view.id === selectedId) || views[0]

  return (
    <div className='w-full min-w-0'>
      {views.length > 1 && (
        <div
          className='flex flex-wrap gap-2 mb-2'
          role='group'
          aria-label='Database views'
        >
          {views.map(({ id, view }) => (
            <button
              key={id}
              type='button'
              aria-pressed={selected.id === id}
              className={`rounded px-3 py-1 text-sm ${selected.id === id ? 'bg-gray-200 dark:bg-gray-700 font-semibold' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}
              onClick={() => setSelectedId(id)}
            >
              {view?.name || view?.type || 'Feed'}
            </button>
          ))}
        </div>
      )}
      {selected.native ? (
        <NativeCollection
          key={selected.id}
          {...props}
          block={{ ...props.block, view_ids: [selected.id] }}
          ctx={getViewContext(props.ctx, selected)}
        />
      ) : (
        <FeedCollection
          {...props}
          view={selected.view}
          rowIds={selected.rowIds}
        />
      )}
    </div>
  )
}

export default function NotionCollection(props) {
  const views = getCollectionViews(props.block, props.ctx?.recordMap)
  if (views.some(view => !view.native || view.inferredGallery)) {
    return (
      <CompatibleCollection key={props.block.id} {...props} views={views} />
    )
  }
  return <NativeCollection {...props} />
}
