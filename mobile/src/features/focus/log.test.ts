import { changeGoal, emptyLog, formatMinutes, parseLog, record, todayMinutes, weekMinutes, weekSummary } from './log'

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour)

describe('odak günlüğü', () => {
  it('bugünün bütün seanslarını türüne bakmadan toplar', () => {
    let log = record(emptyLog, 'reading', 25, '', at(25))
    log = record(log, 'study', 50, 'Matematik', at(25, 23))
    expect(todayMinutes(log, at(25))).toBe(75)
    expect(todayMinutes(log, at(26, 0))).toBe(0)
  })

  it('haftayı bugün dahil son yedi gün sayar', () => {
    let log = record(emptyLog, 'study', 10, '', at(18))
    log = record(log, 'study', 20, '', at(19))
    log = record(log, 'project', 30, '', at(25))
    expect(weekMinutes(log, at(25))).toEqual({ reading: 0, study: 20, project: 30, other: 0 })
  })

  it('son konuları yinelemeden, en yenisi başta tutar', () => {
    let log = emptyLog
    for (const topic of ['A', 'B', 'C', 'D', 'E', ' b ']) log = record(log, 'study', 5, topic, at(25))
    expect(log.topics).toEqual(['b', 'E', 'D', 'C', 'A'])
    expect(record(log, 'study', 5, 'F', at(25)).topics).toEqual(['F', 'b', 'E', 'D', 'C'])
    expect(record(log, 'reading', 5, 'Kitap adı', at(25)).topics).toEqual(log.topics)
  })

  it('eski günleri atar, depoya sığacak kadar küçük kalır', () => {
    let log = emptyLog
    for (let day = 0; day < 90; day += 1) log = record(log, 'study', 600, 'ğ'.repeat(40) + day, new Date(2026, 0, 1 + day))
    expect(Object.keys(log.days)).toHaveLength(35)
    expect(Buffer.byteLength(JSON.stringify(log))).toBeLessThan(2048)
  })

  it('hedefi yarım saatlik adımlarla, sınırlar içinde değiştirir', () => {
    expect(changeGoal(emptyLog, 60).goal).toBe(60)
    expect(changeGoal(emptyLog, 0).goal).toBe(30)
    expect(changeGoal(emptyLog, 9999).goal).toBe(720)
    expect(changeGoal({ ...emptyLog, goal: 60 }, null).goal).toBeNull()
  })

  it('bozuk ya da eksik kaydı boş sayar', () => {
    expect(parseLog(null)).toEqual(emptyLog)
    expect(parseLog('{bozuk')).toEqual(emptyLog)
    expect(parseLog('{"goal":"x","days":{"2026-12-25":[1,"a"]},"topics":[1,"A"]}')).toEqual({ ...emptyLog, topics: ['A'] })
    const log = record(changeGoal(emptyLog, 90), 'other', 5, 'Piyano', at(25))
    expect(parseLog(JSON.stringify(log))).toEqual(log)
  })

  it('süreyi okunur yazar', () => {
    expect([0, 45, 60, 70, 180].map(formatMinutes)).toEqual(['0 dk', '45 dk', '1 sa', '1 sa 10 dk', '3 sa'])
    expect(weekSummary({ reading: 240, study: 360, project: 0, other: 0 })).toBe('4 sa okuma, 6 sa ders')
    expect(weekSummary({ reading: 0, study: 0, project: 0, other: 0 })).toBe('')
  })
})
