import {
  getAlbumImageSource,
  isCollectionAlbumPage
} from '@/lib/notion/collectionAlbum'

const attachment = 'attachment:1234:photo.jpg'
const signedUrl =
  'https://file.notion.com/f/f/space/file.jpg?expirationTimestamp=99999999999&signature=abc'
const image = {
  id: 'img',
  type: 'image',
  properties: { source: [[attachment]] }
}

it('uses the stable attachment for signed Notion album images', () => {
  expect(getAlbumImageSource(signedUrl, image)).toBe(attachment)
})

it('leaves other image and file URLs untouched', () => {
  const external = 'https://example.com/photo.jpg'
  expect(getAlbumImageSource(external, image)).toBe(external)
  expect(getAlbumImageSource(signedUrl, { ...image, type: 'file' })).toBe(
    signedUrl
  )
  expect(
    getAlbumImageSource(signedUrl, {
      ...image,
      properties: { source: [[external]] }
    })
  ).toBe(signedUrl)
})

it('limits the stable-source policy to standalone collection entries with photos', () => {
  const post = {
    type: 'page',
    id: 'album',
    blockMap: {
      block: {
        album: {
          value: {
            id: 'album',
            type: 'page',
            parent_id: 'collection',
            content: ['img']
          }
        },
        img: { value: image }
      },
      collection: { collection: { value: { id: 'collection' } } }
    }
  }
  expect(isCollectionAlbumPage(post)).toBe(true)
  expect(isCollectionAlbumPage({ ...post, type: 'Post' })).toBe(false)
  expect(
    isCollectionAlbumPage({
      ...post,
      blockMap: { ...post.blockMap, collection: {} }
    })
  ).toBe(false)
})
