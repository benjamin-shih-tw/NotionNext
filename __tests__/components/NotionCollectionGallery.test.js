/** @jest-environment node */

import NotionCollection from '@/components/NotionCollection'
import { galleryVisibilityClassName } from '@/lib/notion/galleryVisibilityClassName'
import { execFileSync } from 'child_process'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

jest.mock('react-notion-x', () => {
  const React = require('react')
  return {
    NotionRenderer: ({ blockId }) =>
      React.createElement('div', { 'data-rendered-block': blockId })
  }
})

jest.mock('notion-utils', () => ({
  getTextContent: value => value.map(segment => segment[0]).join('')
}))

jest.mock('react-notion-x/build/third-party/collection', () => {
  const React = require('react')

  return {
    Collection: props => {
      const viewId = props.block?.view_ids?.[0]
      const recordMap = props.ctx?.recordMap
      const view = recordMap?.collection_view?.[viewId]?.value
      const result =
        recordMap?.collection_query?.[props.block?.collection_id]?.[viewId]
          ?.collection_group_results
      return React.createElement('div', {
        'data-collection-class-name': props.className || '',
        'data-view-type': view?.type || '',
        'data-cover-type': view?.format?.gallery_cover?.type || '',
        'data-row-ids': result?.blockIds?.join(',') || ''
      })
    }
  }
})

const galleryView = format => ({ id: 'gallery_view', type: 'gallery', format })

const galleryRecordMap = {
  block: {
    collection_view: {
      value: {
        id: 'collection_view',
        type: 'collection_view',
        collection_id: 'collection',
        view_ids: ['gallery_view']
      }
    }
  },
  collection: {},
  collection_view: {
    gallery_view: {
      value: galleryView({
        gallery_properties: [{ property: 'title', visible: false }]
      })
    }
  },
  collection_query: {},
  signed_urls: {}
}

const nestedGalleryRecordMap = format => ({
  ...galleryRecordMap,
  collection_view: {
    gallery_view: {
      spaceId: 'space',
      value: {
        role: 'reader',
        value: galleryView(format)
      }
    }
  }
})

const nestedGalleryAfterTableRecordMap = format => {
  const recordMap = nestedGalleryRecordMap(format)
  return {
    ...recordMap,
    block: {
      collection_view: {
        value: {
          ...recordMap.block.collection_view.value,
          view_ids: ['table_view', 'gallery_view']
        }
      }
    },
    collection_view: {
      table_view: {
        value: {
          role: 'reader',
          value: { id: 'table_view', type: 'table', format: {} }
        }
      },
      ...recordMap.collection_view
    }
  }
}

const renderCollectionPropsScript = `
  const React = (await import('react')).default
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { NotionRenderer } = await import('react-notion-x')
  const recordMap = ${JSON.stringify(galleryRecordMap)}
  const ProbeCollection = props => {
    const viewId = props.block?.view_ids?.[0]
    const collectionView = props.ctx?.recordMap?.collection_view?.[viewId]?.value
    return React.createElement('output', {
      'data-prop-keys': Object.keys(props).sort().join(','),
      'data-context-view-type': collectionView?.type || 'missing'
    })
  }
  process.stdout.write(
    renderToStaticMarkup(
      React.createElement(NotionRenderer, {
        recordMap,
        components: { Collection: ProbeCollection }
      })
    )
  )
`

describe('Notion Gallery visibility settings', () => {
  it('receives block and renderer context instead of a collectionView prop', () => {
    const markup = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', renderCollectionPropsScript],
      { encoding: 'utf8' }
    )

    expect(markup).toContain('data-prop-keys="block,ctx"')
    expect(markup).toContain('data-context-view-type="gallery"')
  })

  it('reads the Gallery view from the Collection override renderer context', () => {
    const markup = renderToStaticMarkup(
      React.createElement(NotionCollection, {
        block: galleryRecordMap.block.collection_view.value,
        ctx: { recordMap: galleryRecordMap }
      })
    )

    expect(markup).toContain(
      'class="notion-gallery-hide-page-icons notion-gallery-hide-titles"'
    )
  })

  it('unwraps the nested collection-view record returned by Notion', () => {
    const recordMap = nestedGalleryRecordMap({
      gallery_properties: [{ property: 'title', visible: false }]
    })
    const markup = renderToStaticMarkup(
      React.createElement(NotionCollection, {
        block: recordMap.block.collection_view.value,
        ctx: { recordMap }
      })
    )

    expect(markup).toContain(
      'class="notion-gallery-hide-page-icons notion-gallery-hide-titles"'
    )
  })

  it('keeps a visible title from the nested collection-view record', () => {
    const recordMap = nestedGalleryRecordMap({
      gallery_properties: [{ property: 'title', visible: true }]
    })
    const markup = renderToStaticMarkup(
      React.createElement(NotionCollection, {
        block: recordMap.block.collection_view.value,
        ctx: { recordMap }
      })
    )

    expect(markup).toContain('class="notion-gallery-hide-page-icons"')
    expect(markup).not.toContain('notion-gallery-hide-titles')
  })

  it('uses Gallery settings when Gallery is not the first collection view', () => {
    const recordMap = nestedGalleryAfterTableRecordMap({
      gallery_properties: [{ property: 'title', visible: true }]
    })
    const markup = renderToStaticMarkup(
      React.createElement(NotionCollection, {
        block: recordMap.block.collection_view.value,
        ctx: { recordMap }
      })
    )

    expect(markup).toContain('class="notion-gallery-hide-page-icons"')
  })

  it('hides omitted page icons and an explicitly hidden title', () => {
    expect(
      galleryVisibilityClassName(
        galleryView({
          gallery_properties: [{ property: 'title', visible: false }]
        })
      )
    ).toBe('notion-gallery-hide-page-icons notion-gallery-hide-titles')
  })

  it('keeps a visible title while the omitted page-icon setting stays hidden', () => {
    expect(
      galleryVisibilityClassName(
        galleryView({
          gallery_properties: [{ property: 'title', visible: true }]
        })
      )
    ).toBe('notion-gallery-hide-page-icons')
  })

  it('keeps page icons visible when Notion explicitly enables them', () => {
    expect(
      galleryVisibilityClassName(
        galleryView({
          show_page_icon: true,
          gallery_properties: [{ property: 'title', visible: true }]
        })
      )
    ).toBe('')
  })

  it('preserves legacy Gallery data without the page-icon setting', () => {
    expect(
      galleryVisibilityClassName(galleryView({ gallery_title_visible: true }))
    ).toBe('')
  })
})

describe('Notion Feed collection fallback', () => {
  const block = {
    id: 'feed-block',
    type: 'collection_view',
    collection_id: 'collection',
    view_ids: ['feed-view']
  }
  const wrap = value => ({ value })
  const makeRecordMap = (view, blockIds = ['row-b', 'row-a', 'row-b']) => ({
    block: {
      'row-a': wrap({
        id: 'row-a',
        type: 'page',
        properties: { title: [['First']] },
        content: ['image-a']
      }),
      'row-b': wrap({
        id: 'row-b',
        type: 'page',
        properties: { title: [['Second']] },
        content: ['image-b']
      }),
      'image-a': wrap({ id: 'image-a', type: 'image' }),
      'image-b': wrap({ id: 'image-b', type: 'image' }),
      hidden: wrap({
        id: 'hidden',
        type: 'page',
        properties: { title: [['Hidden']] }
      })
    },
    collection: { collection: wrap({ id: 'collection', name: [['照片集']] }) },
    collection_view: view ? { 'feed-view': wrap(view) } : {},
    collection_query: {
      collection: { 'feed-view': { collection_group_results: { blockIds } } }
    },
    signed_urls: {}
  })
  const render = recordMap =>
    renderToStaticMarkup(
      React.createElement(NotionCollection, { block, ctx: { recordMap } })
    )

  it('renders only the queried rows and their nested blocks if view metadata is missing', () => {
    const markup = render(makeRecordMap())
    expect(markup).toContain('照片集')
    expect(markup).toContain('notion-collection-feed')
    expect(markup).toContain('data-rendered-block="image-a"')
    expect(markup).toContain('data-rendered-block="image-b"')
    expect(markup.indexOf('Second')).toBeLessThan(markup.indexOf('First'))
    expect(markup.match(/Second/g)).toHaveLength(1)
    expect(markup).not.toContain('Hidden')
  })

  it('infers a clickable gallery for queried albums when view metadata is missing', () => {
    const recordMap = makeRecordMap()
    recordMap.block['image-a'].value.properties = {
      source: [['https://example.com/a.jpg']]
    }
    recordMap.block['image-b'].value.properties = {
      source: [['https://example.com/b.jpg']]
    }
    const markup = render(recordMap)
    expect(markup).toContain('data-view-type="gallery"')
    expect(markup).toContain('data-cover-type="page_content_first"')
    expect(markup).toContain('data-row-ids="row-b,row-a"')
    expect(markup).not.toContain('notion-collection-feed')
    expect(recordMap.collection_view).toEqual({})
  })

  it('preserves an explicit gallery view and its cover settings', () => {
    const markup = render(
      makeRecordMap({
        id: 'feed-view',
        type: 'gallery',
        format: { gallery_cover: { type: 'page_cover' } }
      })
    )
    expect(markup).toContain('data-view-type="gallery"')
    expect(markup).toContain('data-cover-type="page_cover"')
    expect(markup).not.toContain('notion-collection-feed')
  })

  it('renders an explicit Feed view and respects its hidden collection name', () => {
    const recordMap = makeRecordMap({
      id: 'feed-view',
      type: 'feed',
      format: { hide_linked_collection_name: true }
    })
    recordMap.block['image-a'].value.properties = {
      source: [['https://example.com/a.jpg']]
    }
    const markup = render(recordMap)
    expect(markup).toContain('notion-collection-feed')
    expect(markup).toContain('Second')
    expect(markup).not.toContain('照片集')
  })

  it('does not expose unqueried rows for an empty result', () => {
    const markup = render(makeRecordMap(undefined, []))
    expect(markup).toContain('No entries')
    expect(markup).not.toContain('First')
    expect(markup).not.toContain('Hidden')
  })

  it('continues to delegate native table views to the original renderer', () => {
    const markup = render(makeRecordMap({ id: 'feed-view', type: 'table' }))
    expect(markup).toContain('data-collection-class-name')
    expect(markup).not.toContain('notion-collection-feed')
  })
})
