import { SCENES, findScene } from './scenes'

test('ortam kimlikleri benzersizdir', () => {
  expect(new Set(SCENES.map((scene) => scene.id)).size).toBe(SCENES.length)
})

test('saklanan ortam bulunur, bilinmeyen değer sade görünüme düşer', () => {
  expect(findScene('rain').label).toBe('Yağmurlu pencere')
  expect(findScene('silinmis-ortam').id).toBe('plain')
  expect(findScene(null).id).toBe('plain')
})

test('sade görünümün fotoğrafı ve sesi yoktur', () => {
  expect(findScene('plain')).toMatchObject({ image: null, sound: null })
})
