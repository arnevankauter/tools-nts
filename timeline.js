(function () {
  function formatTimecode(seconds) {
    const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    return hours + ":" + String(minutes).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
  }

  function parseTimecode(text) {
    const raw = String(text || "").trim();
    if (!/^\d+:\d+/.test(raw)) return null;
    const parts = raw.split(":").map(Number);
    if (parts.some((part) => !Number.isFinite(part))) return null;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return null;
  }

  function finiteNumber(value) {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  }

  function trackTiming(item) {
    const offset = finiteNumber(item && item.offset);
    const estimate = finiteNumber(item && item.offset_estimate);
    const duration = finiteNumber(item && item.duration);
    const durationEstimate = finiteNumber(item && item.duration_estimate);
    if (offset != null) {
      return {
        time: offset,
        estimated: false,
        length: duration != null ? duration : durationEstimate
      };
    }
    if (estimate != null) {
      return {
        time: estimate,
        estimated: true,
        length: durationEstimate != null ? durationEstimate : duration
      };
    }
    return { time: null, estimated: false, length: null };
  }

  // stops are sorted by time. range is { startY, endY, endTime }.
  function yAtTime(stops, time, range) {
    const t = Number.isFinite(time) ? Math.max(0, time) : 0;
    if (!stops.length) return range.startY;
    const first = stops[0];
    if (t <= first.time) {
      if (!(first.time > 0)) return first.y;
      const ratio = t / first.time;
      return range.startY + (first.y - range.startY) * ratio;
    }
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (t < b.time && b.time > a.time) {
        const ratio = (t - a.time) / (b.time - a.time);
        return a.y + (b.y - a.y) * ratio;
      }
    }
    const last = stops[stops.length - 1];
    const endTime = Math.max(range.endTime, last.time);
    if (!(endTime > last.time)) return last.y;
    const ratio = Math.min(1, (t - last.time) / (endTime - last.time));
    return last.y + (range.endY - last.y) * ratio;
  }

  function timeAtY(stops, y, range) {
    if (!stops.length) return 0;
    const first = stops[0];
    if (y <= first.y) {
      const span = first.y - range.startY;
      if (!(span > 0) || !(first.time > 0)) return 0;
      const ratio = Math.min(1, Math.max(0, (y - range.startY) / span));
      return first.time * ratio;
    }
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (y < b.y && b.y > a.y && b.time > a.time) {
        const ratio = (y - a.y) / (b.y - a.y);
        return a.time + (b.time - a.time) * ratio;
      }
    }
    const last = stops[stops.length - 1];
    const endTime = Math.max(range.endTime, last.time);
    const span = range.endY - last.y;
    if (!(span > 0)) return endTime;
    const ratio = Math.min(1, Math.max(0, (y - last.y) / span));
    return last.time + (endTime - last.time) * ratio;
  }

  // Last track whose start is at or just before `time`. Untimed tracks are skipped.
  function indexAtTime(times, time) {
    const t = Number.isFinite(time) ? time : 0;
    let index = -1;
    for (let i = 0; i < times.length; i++) {
      if (times[i] != null && times[i] <= t + 0.25) index = i;
    }
    return index;
  }

  function endTimeFor(times, lengths, mediaDuration) {
    let lastTime = 0;
    let lastLength = null;
    for (let i = 0; i < times.length; i++) {
      if (times[i] == null) continue;
      lastTime = times[i];
      lastLength = lengths[i];
    }
    if (Number.isFinite(mediaDuration) && mediaDuration > lastTime) return mediaDuration;
    if (Number.isFinite(lastLength) && lastLength > 0) return lastTime + lastLength;
    return lastTime + 60;
  }

  const api = {
    formatTimecode,
    parseTimecode,
    trackTiming,
    yAtTime,
    timeAtY,
    indexAtTime,
    endTimeFor
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.NtsTimeline = api;
})();
