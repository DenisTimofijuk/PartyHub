type Player = { playVideo(): void; destroy(): void };
type PlayerEvents = {
  onReady(event: { target: Player }): void;
  onStateChange(event: { data: number }): void;
  onError(event: { data: number }): void;
  onAutoplayBlocked(): void;
};
type PlayerWindow = Window & {
  YT?: { Player?: new (frame: HTMLIFrameElement, config: { events: PlayerEvents }) => Player };
  onYouTubeIframeAPIReady?: () => void;
};

type PlaybackStatus = 'playing' | 'unavailable' | 'autoplay-blocked' | 'player-error'
  | 'player-api-unavailable' | 'player-timeout' | 'not-visible';
export type PlaybackReport = { status: PlaybackStatus; message: string; code?: number };
let apiLoading: Promise<void> | undefined;

function loadPlayerApi() {
  const win: PlayerWindow = window;
  if (win.YT?.Player) return Promise.resolve();
  return apiLoading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    const timer = window.setTimeout(failed, 7000);
    function failed() {
      window.clearTimeout(timer);
      delete win.onYouTubeIframeAPIReady;
      script.remove();
      apiLoading = undefined;
      reject(new Error('YouTube player API unavailable'));
    }
    win.onYouTubeIframeAPIReady = () => {
      if (!win.YT?.Player) return failed();
      window.clearTimeout(timer);
      delete win.onYouTubeIframeAPIReady;
      resolve();
    };
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = failed;
    document.head.append(script);
  });
}

function playerError(code: number): PlaybackReport {
  if (code === 100 || code === 101 || code === 150) {
    return { status: 'unavailable', code, message: `YouTube rejected this video for embedded playback (code ${code}).` };
  }
  const message = code === 153
    ? 'YouTube did not receive the page referrer it requires (code 153). This is not a video-specific restriction.'
    : `The YouTube player reported an error (code ${code}). This does not confirm the video is unavailable.`;
  return { status: 'player-error', code, message };
}

export function mountYouTubePlayer(container: HTMLElement, id: string, report: (event: PlaybackReport) => void) {
  const frame = document.createElement('iframe');
  const params = new URLSearchParams({ enablejsapi: '1', origin: window.location.origin, playsinline: '1' });
  frame.src = `https://www.youtube.com/embed/${id}?${params}`;
  frame.title = 'YouTube video player';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  container.append(frame);

  let player: Player | undefined;
  let ready = false;
  let attempted = false;
  let visible = false;
  let disposed = false;
  let settled = false;
  let last: PlaybackStatus | undefined;
  let finish!: (value: PlaybackStatus | 'closed') => void;
  const outcome = new Promise<PlaybackStatus | 'closed'>(resolve => { finish = resolve; });

  function emit(event: PlaybackReport) {
    if (disposed || last === event.status) return;
    if (!settled) {
      settled = true;
      window.clearTimeout(timer);
      visibility.disconnect();
      finish(event.status);
    }
    last = event.status;
    report(event);
  }

  function tryPlay() {
    if (!player || !ready || !visible || attempted || disposed || settled) return;
    attempted = true;
    try {
      player.playVideo();
    } catch {
      emit({ status: 'player-error', message: 'The player did not accept the playback request. Try its Play control.' });
    }
  }

  // YouTube requires an autoplaying embedded player to be visible on screen.
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio > 0.5;
    tryPlay();
  }, { threshold: 0.51 });
  visibility.observe(frame);
  frame.scrollIntoView({ block: 'nearest' });
  const timer = window.setTimeout(() => {
    emit(ready && !attempted
      ? { status: 'not-visible', message: 'The player was not visible enough for autoplay. Scroll to it and press Play.' }
      : { status: 'player-timeout', message: 'Playback did not confirm in time. Try Play or Watch on YouTube.' });
  }, 11000);

  void loadPlayerApi().then(() => {
    if (disposed) return;
    const PlayerClass = (window as PlayerWindow).YT?.Player;
    if (!PlayerClass) throw new Error('YouTube player API unavailable');
    player = new PlayerClass(frame, { events: {
      onReady(event) {
        if (disposed) return;
        player = event.target;
        ready = true;
        tryPlay();
      },
      onStateChange(event) {
        if (event.data === 1) emit({ status: 'playing', message: 'Playing in the YouTube player.' });
      },
      onError(event) { emit(playerError(event.data)); },
      onAutoplayBlocked() {
        emit({ status: 'autoplay-blocked', message: 'The browser blocked autoplay. Press Play in the player to try this video.' });
      },
    } });
  }).catch(() => emit({
    status: 'player-api-unavailable',
    message: 'The YouTube player API did not load. Try Play in the frame or Watch on YouTube.',
  }));

  return {
    outcome,
    close() {
      disposed = true;
      window.clearTimeout(timer);
      visibility.disconnect();
      finish('closed');
      player?.destroy();
      frame.remove();
    },
  };
}
