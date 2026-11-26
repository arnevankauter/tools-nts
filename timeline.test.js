const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("./timeline");

// Masayoshi Fujita, 25 Nov 2026. Estimates are the rows NTS shows as --:--.
const TIMES = [12, 400, 743, 981, 1458, 1590, 1800, 2041, 2230, 2580, 2700, 2920, 3290];
const YS = TIMES.map((_, index) => 20 + index * 48);

function stops() {
  return TIMES.map((time, index) => ({ time, y: YS[index] }));
}

function range() {
  return { startY: 4, endY: 20 + 13 * 48, endTime: 3600 };
}

test("formats timestamps the way NTS prints them", () => {
  assert.equal(T.formatTimecode(12), "0:00:12");
  assert.equal(T.formatTimecode(400), "0:06:40");
  assert.equal(T.formatTimecode(981), "0:16:21");
  assert.equal(T.formatTimecode(1590), "0:26:30");
  assert.equal(T.formatTimecode(2041), "0:34:01");
  assert.equal(T.formatTimecode(2230), "0:37:10");
  assert.equal(T.formatTimecode(2920), "0:48:40");
});

test("parses a stamp and ignores a missing one", () => {
  assert.equal(T.parseTimecode("0:16:21"), 981);
  assert.equal(T.parseTimecode("1:02:03"), 3723);
  assert.equal(T.parseTimecode("--:--"), null);
  assert.equal(T.parseTimecode(""), null);
});

test("prefers a real offset and falls back to the estimate", () => {
  assert.deepEqual(T.trackTiming({ offset: 400, duration: 300, offset_estimate: 10 }), {
    time: 400,
    estimated: false,
    length: 300
  });
  assert.deepEqual(
    T.trackTiming({ offset: null, offset_estimate: 1458, duration: null, duration_estimate: 132 }),
    { time: 1458, estimated: true, length: 132 }
  );
  assert.deepEqual(T.trackTiming({ offset: null, offset_estimate: null }), {
    time: null,
    estimated: false,
    length: null
  });
});

test("places the playhead on a row at that track's offset", () => {
  const y = T.yAtTime(stops(), 981, range());
  assert.equal(y, YS[3]);
});

test("slides between rows in proportion to the time between them", () => {
  const y = T.yAtTime(stops(), (400 + 743) / 2, range());
  assert.ok(Math.abs(y - (YS[1] + YS[2]) / 2) < 0.001);
});

test("starts at the top of the list before the first track", () => {
  assert.equal(T.yAtTime(stops(), 0, range()), 4);
  const y = T.yAtTime(stops(), 6, range());
  assert.ok(y > 4 && y < YS[0]);
});

test("keeps moving through the last track until the show ends", () => {
  const atLast = T.yAtTime(stops(), 3290, range());
  const later = T.yAtTime(stops(), 3290 + (3600 - 3290) / 2, range());
  assert.equal(atLast, YS[12]);
  assert.ok(later > YS[12] && later < range().endY);
});

test("clicking a spot on the line seeks back to the same time", () => {
  const sample = 1200;
  const y = T.yAtTime(stops(), sample, range());
  const back = T.timeAtY(stops(), y, range());
  assert.ok(Math.abs(back - sample) < 0.001);
});

test("picks the track that has already started, including estimates", () => {
  assert.equal(T.indexAtTime(TIMES, 11), -1);
  assert.equal(T.indexAtTime(TIMES, 12), 0);
  assert.equal(T.indexAtTime(TIMES, 1000), 3);
  assert.equal(T.indexAtTime(TIMES, 1458), 4);
  assert.equal(T.indexAtTime(TIMES, 1589), 4);
  assert.equal(T.indexAtTime(TIMES, 1590), 5);
});

test("uses the audio duration as the end of the line", () => {
  assert.equal(T.endTimeFor(TIMES, TIMES.map(() => 30), 4000), 4000);
  assert.equal(T.endTimeFor([10, null, 50], [null, null, 20], NaN), 70);
});
