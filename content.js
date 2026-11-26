(function () {
  const T = globalThis.NtsTimeline;
  const EPISODE_PATH = /^\/shows\/([^/]+)\/episodes\/([^/]+)\/?$/;

  const overlay = document.createElement("div");
  overlay.className = "nts-playhead";
  overlay.hidden = true;
  overlay.innerHTML =
    '<div class="nts-playhead__rail"></div>' +
    '<div class="nts-playhead__played"></div>' +
    '<div class="nts-playhead__ticks"></div>' +
    '<div class="nts-playhead__head"></div>' +
    '<div class="nts-playhead__hit" role="slider" tabindex="0" aria-label="Playback position" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"></div>';
  document.documentElement.appendChild(overlay);

  const playedEl = overlay.querySelector(".nts-playhead__played");
  const ticksEl = overlay.querySelector(".nts-playhead__ticks");
  const headEl = overlay.querySelector(".nts-playhead__head");
  const hitEl = overlay.querySelector(".nts-playhead__hit");

  let warned = false;
  let dragging = false;
  let tickSignature = "";
  let ariaSecond = -1;
  let api = { path: "", tracks: null };

  function episodeFromPath(pathname) {
    const match = pathname.match(EPISODE_PATH);
    if (!match) return null;
    return {
      show: decodeURIComponent(match[1]),
      episode: decodeURIComponent(match[2])
    };
  }

  function trackRows(list) {
    return [...list.querySelectorAll(":scope > li.track")];
  }

  function tracksFromDom(rows) {
    return rows.map((row) => ({
      artist: text(row, ".track__artist"),
      title: text(row, ".track__title"),
      time: T.parseTimecode(text(row, ".track__timestamp")),
      estimated: false,
      length: null
    }));
  }

  function tracksFromApi(results) {
    return results.map((item) => {
      const timing = T.trackTiming(item);
      return {
        artist: item.artist || "",
        title: item.title || "",
        time: timing.time,
        estimated: timing.estimated,
        length: timing.length
      };
    });
  }

  function text(row, selector) {
    const node = row.querySelector(selector);
    return node ? node.textContent.replace(/\s+/g, " ").trim() : "";
  }

  function audioElement() {
    const nodes = [...document.querySelectorAll(".soundcloud-player__content audio")];
    return (
      nodes.find((audio) => !audio.paused && !audio.ended && audio.readyState >= 2) ||
      nodes.find((audio) => audio.currentSrc && !audio.paused) ||
      nodes.find((audio) => audio.currentSrc) ||
      nodes.find((audio) => audio.readyState > 0) ||
      nodes[0] ||
      null
    );
  }

  function loadTracklist(pathname, episode) {
    if (api.path === pathname) return;
    api = { path: pathname, tracks: null };
    const url =
      "https://www.nts.live/api/v2/shows/" +
      encodeURIComponent(episode.show) +
      "/episodes/" +
      encodeURIComponent(episode.episode) +
      "/tracklist";
    fetchAll(url)
      .then((results) => {
        if (api.path !== pathname) return;
        api.tracks = tracksFromApi(results);
      })
      .catch((error) => {
        if (api.path !== pathname) return;
        console.warn("[nts-playhead] tracklist", error);
      });
  }

  async function fetchAll(url) {
    const results = [];
    let next = url;
    while (next && results.length < 500) {
      const response = await fetch(next);
      if (!response.ok) throw new Error("tracklist " + response.status);
      const data = await response.json();
      results.push(...(data.results || []));
      const link = (data.links || []).find((item) => item.rel === "next");
      next = link && link.href && link.href !== url ? link.href : null;
      url = next;
    }
    return results;
  }

  function modelFor(rows) {
    if (api.tracks && api.tracks.length === rows.length) return api.tracks;
    return tracksFromDom(rows);
  }

  function measure(list, rows, tracks) {
    const listRect = list.getBoundingClientRect();
    const stops = [];
    rows.forEach((row, index) => {
      const stamp = row.querySelector(".track__timestamp") || row;
      const rect = stamp.getBoundingClientRect();
      const y = rect.top - listRect.top + rect.height / 2;
      const track = tracks[index];
      if (track && track.time != null) {
        stops.push({
          time: track.time,
          y,
          estimated: track.estimated,
          index
        });
      }
    });
    stops.sort((a, b) => a.time - b.time);
    return { listRect, stops };
  }

  function syncTicks(stops) {
    const signature = stops
      .map((stop) => stop.index + ":" + stop.time + (stop.estimated ? "e" : ""))
      .join("|");
    if (signature !== tickSignature) {
      tickSignature = signature;
      ticksEl.replaceChildren();
      stops.forEach(() => {
        const tick = document.createElement("div");
        tick.className = "nts-playhead__tick";
        ticksEl.appendChild(tick);
      });
    }
    const ticks = ticksEl.children;
    stops.forEach((stop, index) => {
      const tick = ticks[index];
      tick.style.transform = "translate3d(0," + stop.y.toFixed(2) + "px,0)";
      tick.classList.toggle("nts-playhead__tick--estimate", stop.estimated);
    });
  }

  function highlight(rows, index) {
    rows.forEach((row, rowIndex) => {
      row.classList.toggle("nts-playhead-current", rowIndex === index);
    });
  }

  function clearHighlight() {
    document.querySelectorAll(".nts-playhead-current").forEach((row) => {
      row.classList.remove("nts-playhead-current");
    });
  }

  function hide() {
    overlay.hidden = true;
    tickSignature = "";
    ticksEl.replaceChildren();
    clearHighlight();
  }

  // Until the API arrives, the server HTML only has the first few timestamps.
  // Keep the playhead inside those known rows instead of stretching them
  // over the rest of the list.
  function rangeFor(listRect, stops, tracks, duration) {
    const usingApi = Boolean(api.tracks && api.tracks.length === tracks.length);
    const lastStop = stops[stops.length - 1];
    return {
      startY: 4,
      endY: usingApi ? Math.max(8, listRect.height - 4) : lastStop ? lastStop.y : 4,
      endTime: usingApi
        ? T.endTimeFor(
            tracks.map((track) => track.time),
            tracks.map((track) => track.length),
            duration
          )
        : lastStop
          ? lastStop.time
          : 0
    };
  }

  function paint(list, rows) {
    const tracks = modelFor(rows);
    const { listRect, stops } = measure(list, rows, tracks);
    const times = tracks.map((track) => track.time);
    const audio = audioElement();
    const time = audio ? audio.currentTime : 0;
    highlight(rows, T.indexAtTime(times, audio ? time : -1));

    const offscreen = listRect.height < 8 || listRect.bottom < 0 || listRect.top > window.innerHeight;
    if (offscreen) {
      overlay.hidden = true;
      return;
    }

    overlay.hidden = false;
    overlay.style.left = listRect.left + "px";
    overlay.style.top = listRect.top + "px";
    overlay.style.height = listRect.height + "px";

    const duration = audio && Number.isFinite(audio.duration) ? audio.duration : NaN;
    const range = rangeFor(listRect, stops, tracks, duration);
    const y = stops.length ? T.yAtTime(stops, time, range) : range.startY;

    playedEl.style.height = Math.max(0, y) + "px";
    headEl.style.transform = "translate3d(0," + (y - 3.5).toFixed(2) + "px,0)";
    headEl.hidden = !audio;
    syncTicks(stops);

    const second = Math.floor(time);
    if (second !== ariaSecond) {
      ariaSecond = second;
      const index = T.indexAtTime(times, audio ? time : -1);
      const track = index >= 0 ? tracks[index] : null;
      const label = track
        ? T.formatTimecode(time) + ", " + track.artist + " — " + track.title
        : T.formatTimecode(time);
      hitEl.setAttribute("aria-valuemax", String(Math.floor(range.endTime)));
      hitEl.setAttribute("aria-valuenow", String(Math.max(0, second)));
      hitEl.setAttribute("aria-valuetext", label);
      headEl.title = label;
    }
  }

  function render() {
    const pathname = location.pathname;
    const episode = episodeFromPath(pathname);
    if (!episode) {
      if (api.path) api = { path: "", tracks: null };
      hide();
      return;
    }
    if (api.path !== pathname) {
      ariaSecond = -1;
      tickSignature = "";
      clearHighlight();
    }
    loadTracklist(pathname, episode);

    const list = document.querySelector(".tracklist .tracklist__tracks");
    if (!list) {
      hide();
      return;
    }
    const rows = trackRows(list);
    if (!rows.length) {
      hide();
      return;
    }
    paint(list, rows);
  }

  function seekFromPointer(event) {
    const list = document.querySelector(".tracklist .tracklist__tracks");
    const audio = audioElement();
    if (!list || !audio) return;
    const rows = trackRows(list);
    const tracks = modelFor(rows);
    const { listRect, stops } = measure(list, rows, tracks);
    const duration = Number.isFinite(audio.duration) ? audio.duration : NaN;
    const range = rangeFor(listRect, stops, tracks, duration);
    const y = event.clientY - listRect.top;
    let next = T.timeAtY(stops, y, range);
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      next = Math.min(next, audio.duration);
    }
    try {
      audio.currentTime = Math.max(0, next);
    } catch (error) {
      // The episode stream isn't seekable until playback has started.
    }
  }

  hitEl.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    dragging = true;
    hitEl.setPointerCapture(event.pointerId);
    seekFromPointer(event);
    event.preventDefault();
  });

  hitEl.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    seekFromPointer(event);
  });

  function endDrag() {
    dragging = false;
  }

  hitEl.addEventListener("pointerup", endDrag);
  hitEl.addEventListener("pointercancel", endDrag);

  hitEl.addEventListener("keydown", (event) => {
    const audio = audioElement();
    if (!audio) return;
    const step = event.shiftKey ? 30 : 5;
    let next = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = audio.currentTime + step;
    if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = audio.currentTime - step;
    if (event.key === "Home") next = 0;
    if (event.key === "End" && Number.isFinite(audio.duration)) next = audio.duration;
    if (next == null) return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) next = Math.min(next, audio.duration);
    try {
      audio.currentTime = Math.max(0, next);
    } catch (error) {
      // The episode stream isn't seekable until playback has started.
    }
    event.preventDefault();
  });

  function frame() {
    try {
      render();
    } catch (error) {
      if (!warned) {
        warned = true;
        console.error("[nts-playhead]", error);
      }
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
