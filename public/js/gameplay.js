// @ts-nocheck
import telephoneAudioUrl from '../../assets/telephone.aac?url';
import acAudioUrl from '../../assets/ac.aac?url';
import completionAudioUrl from '../../assets/completion.mp3?url';
import tvVideoOneUrl from '../tv_video/video-1.webm?url';
import tvVideoTwoUrl from '../tv_video/video-2.webm?url';
import tvAudioOneUrl from '../tv_video/audio-1.aac?url';
import tvAudioTwoUrl from '../tv_video/audio-2.aac?url';

// ==========================================
// PENGATURAN VOLUME & AUDIO SPASIAL (AC & TELEPON)
// Anda bisa mengubah nilai di bawah ini secara manual:
// - volume       : Kekuatan volume dasar (1.0 = 100%, 1.5 = 150%, 2.0 = 200%)
// - refDistance  : Jarak (meter) di mana suara masih terdengar 100% penuh
// - maxDistance  : Jarak terjauh (meter) sebelum suara berhenti mengecil
// - rolloffFactor: Kecepatan penurunan suara (semakin kecil angkanya, suara tidak cepat hilang saat menjauh)
// ==========================================
export const SPATIAL_AUDIO_CONFIG = {
  ac: {
    volume: 1.6,
    refDistance: 2.5,
    maxDistance: 25,
    rolloffFactor: 0.45
  },
  phone: {
    volume: 1.5,
    refDistance: 2.0,
    maxDistance: 20,
    rolloffFactor: 0.5
  }
};

const LIGHTING_SCORES = {25: 35, 50: 75, 75: 100, 100: 40};
const LIGHT_LEVELS = {25: 0.34, 50: 0.67, 75: 1, 100: 1.34};
const MISSION_COUNT = 7;
const CINEMA_ENDING_TIMELINE = Object.freeze({
  triggerDelayMs: 700,
  totalDurationMs: 45000,
  grainJitterMs: 180,
  theEnd: {startMs: 0, fadeMs: 700, holdMs: 1700},
  opening: {startMs: 3100, fadeMs: 250, cardDurationsMs: [5700, 5700, 5800]},
  rolling: {startMs: 20300, durationMs: 18500, fadeMs: 400},
  postRollingDelayMs: 800,
  final: {fadeMs: 400, cardDurationsMs: [2000, 2000]},
  finalBlack: {durationMs: 1400}
});
const SPEAKER_FACING_DOT = Math.cos(THREE.MathUtils.degToRad(60));
const ERGOSIM_URL = 'https://projek-2-enuma.vercel.app/';

AFRAME.registerComponent('ergonomics-gameplay', {
  init() {
    this.audioState = {
      tvOn: false,
      speakerLeftOn: true,
      speakerLeftVolume: 70,
      speakerRightOn: true,
      speakerRightVolume: 70,
      acOn: true,
      acMode: 'turbo',
      acTemperature: 16,
      acError: true,
      phoneOn: true
    };
    this.audioState.acTemperature ??= 16;
    this.phoneAudio = new Audio(telephoneAudioUrl);
    this.phoneAudio.loop = true;
    this.phoneAudio.crossOrigin = 'anonymous';
    this.phoneAudioStarting = false;
    this.onPhoneUserGesture = () => this.syncPhoneAudio();
    document.addEventListener('pointerdown', this.onPhoneUserGesture, true);
    document.addEventListener('keydown', this.onPhoneUserGesture, true);
    this.syncPhoneAudio();
    this.acAudio = new Audio(acAudioUrl);
    this.acAudio.loop = true;
    this.acAudio.crossOrigin = 'anonymous';
    this.acAudioStarting = false;
    this.acAudioContext = new AudioContext();
    this.initTVMedia();
    this.initSpatialAudioSources();
    this.gameplayStarted = false;
    this.onACUserGesture = () => this.syncACAudio();
    document.addEventListener('pointerdown', this.onACUserGesture, true);
    document.addEventListener('keydown', this.onACUserGesture, true);
    this.onTVUserGesture = () => {
      this.tvVideoNeedsGesture = false;
      this.tvAudioNeedsGesture = false;
      this.syncTVPlayback();
    };
    document.addEventListener('pointerdown', this.onTVUserGesture, true);
    document.addEventListener('keydown', this.onTVUserGesture, true);
    this.onTVVisibilityChange = () => {
      if (document.hidden) {
        this.tvVideo?.pause();
        this.tvAudio?.pause();
      } else {
        this.syncTVPlayback();
      }
    };
    document.addEventListener('visibilitychange', this.onTVVisibilityChange);
    this.onTVVideoWaiting = () => {
      this.tvVideoBuffering = true;
      this.tvAudio?.pause();
    };
    this.onTVVideoPlaying = () => {
      this.tvVideoBuffering = false;
      this.syncTVPlayback();
    };
    this.onTVVideoSeeking = () => {
      this.tvVideoBuffering = true;
      this.tvAudio?.pause();
    };
    this.onTVVideoSeeked = () => {
      this.tvVideoBuffering = false;
      this.syncTVPlayback(true);
    };
    this.onTVMediaReady = () => this.syncTVPlayback();
    this.tvVideo.addEventListener('waiting', this.onTVVideoWaiting);
    this.tvVideo.addEventListener('playing', this.onTVVideoPlaying);
    this.tvVideo.addEventListener('seeking', this.onTVVideoSeeking);
    this.tvVideo.addEventListener('seeked', this.onTVVideoSeeked);
    this.tvAudio.addEventListener('loadedmetadata', this.onTVMediaReady);
    this.tvAudio.addEventListener('canplay', this.onTVMediaReady);
    this.tvVideo.addEventListener('canplay', this.onTVMediaReady);
    this.onGameplayStarted = () => {
      if (this.gameplayStarted || document.body.classList.contains('is-start-menu-open')) return;
      this.gameplayStarted = true;
      this.ensureAudioContextRunning();
      this.syncPhoneAudio();
      this.syncACAudio();
    };
    this.el.addEventListener('gameplay-started', this.onGameplayStarted);
    this.lightOn = false;
    this.brightness = 25;
    this.acInspected = false;
    this.brightnessAdjusted = false;
    this.inspectedSpeakers = new Set();
    this.activeTarget = null;
    this.moveItem = null;
    this.appliedTV = null;
    this.lastTargetCheck = 0;
    this.lastGameplayTime = 0;
    this.rotationBlockedUntil = 0;
    this.lastSpeakerMissionDebugKey = '';
    this.panelHadPointerLock = false;
    this.panelPreviousFocus = null;
    this.scoringReady = false;
    this.runtimeItems = new WeakMap();
    this.panel = document.getElementById('interaction-panel');
    this.title = document.getElementById('interaction-title');
    this.controls = document.getElementById('interaction-controls');
    this.missionText = document.getElementById('mission-text');
    this.missionToggle = document.getElementById('mission-toggle');
    this.missionMinimize = document.getElementById('mission-minimize');
    this.missionFitFrame = 0;
    this.onMissionResize = () => this.scheduleMissionFit();
    window.addEventListener('resize', this.onMissionResize);
    window.visualViewport?.addEventListener('resize', this.onMissionResize);
    this.missionCollapsed = false;
    this.onMissionToggle = () => this.setMissionCollapsed(false);
    this.onMissionMinimize = () => this.setMissionCollapsed(true);
    this.missionToggle?.addEventListener('click', this.onMissionToggle);
    this.missionMinimize?.addEventListener('click', this.onMissionMinimize);
    this.missionTitle = document.getElementById('mission-title');
    this.missionDescription = document.getElementById('mission-description');
    this.missionCount = document.getElementById('mission-count');
    this.missionStatus = document.getElementById('mission-status');
    this.missionObjectives = document.getElementById('mission-objectives');
    this.missionIndex = 0;
    this.missionComplete = false;
    this.missionAdvanceAt = 0;
    this.missionRenderKey = '';
    this.gameCompleted = false;
    this.cinemaPhase = 'idle';
    this.cinemaStartedAt = 0;
    this.cinemaFadeStarted = false;
    this.cinemaReloadScheduled = false;
    this.cinemaSequenceStarted = false;
    this.cinemaSequenceTimeout = 0;
    this.cinemaSequenceStartedAt = 0;
    this.cinemaSequenceTimers = [];
    this.cinemaBlackout = document.getElementById('cinema-blackout');
    this.cinemaEnding = document.getElementById('cinema-ending');
    this.cinemaEndTitle = this.cinemaEnding?.querySelector('.cinema-ending__title');
    this.cinemaOpening = this.cinemaEnding?.querySelector('.cinema-ending__opening');
    this.cinemaOpeningCards = [...(this.cinemaOpening?.querySelectorAll('.cinema-ending__opening-card') || [])];
    this.cinemaCreditsRoll = this.cinemaEnding?.querySelector('.cinema-ending__roll');
    this.cinemaCreditsCrawl = this.cinemaEnding?.querySelector('.cinema-ending__crawl');
    this.cinemaFinal = this.cinemaEnding?.querySelector('.cinema-ending__final');
    this.cinemaFinalCards = [...(this.cinemaEnding?.querySelectorAll('.cinema-ending__final-card') || [])];
    this.cinemaEnding?.style.setProperty('--cinema-the-end-fade-ms', `${CINEMA_ENDING_TIMELINE.theEnd.fadeMs}ms`);
    this.cinemaEnding?.style.setProperty('--cinema-opening-fade-ms', `${CINEMA_ENDING_TIMELINE.opening.fadeMs}ms`);
    this.cinemaEnding?.style.setProperty('--cinema-roll-fade-ms', `${CINEMA_ENDING_TIMELINE.rolling.fadeMs}ms`);
    this.cinemaEnding?.style.setProperty('--cinema-final-fade-ms', `${CINEMA_ENDING_TIMELINE.final.fadeMs}ms`);
    this.cinemaEnding?.style.setProperty('--cinema-black-fade-ms', `${CINEMA_ENDING_TIMELINE.finalBlack.durationMs}ms`);
    this.cinemaEnding?.style.setProperty('--cinema-grain-jitter-ms', `${CINEMA_ENDING_TIMELINE.grainJitterMs}ms`);
    this.cinemaCreditsCrawl?.style.setProperty('--cinema-roll-duration-ms', `${CINEMA_ENDING_TIMELINE.rolling.durationMs}ms`);
    this.onCinemaBlackoutTransitionEnd = event => {
      if (event.target !== this.cinemaBlackout || event.propertyName !== 'opacity' ||
          !this.cinemaFadeStarted || this.cinemaPhase !== 'cinematic' ||
          this.cinemaSequenceStarted || this.cinemaSequenceTimeout) return;
      this.cinemaSequenceTimeout = window.setTimeout(() => {
        this.cinemaSequenceTimeout = 0;
        this.startCinemaEndingSequence();
      }, CINEMA_ENDING_TIMELINE.triggerDelayMs);
    };
    this.cinemaBlackout?.addEventListener('transitionend', this.onCinemaBlackoutTransitionEnd);
    this.completionPopup = document.getElementById('game-completion-popup');
    this.completionAudio = new Audio(completionAudioUrl);
    this.completionAudio.preload = 'auto';
    this.completionPopupFallbackTimeout = 0;
    this.onCompletionAudioEnded = () => this.dismissCompletionPopup();
    this.completionAudio.addEventListener('ended', this.onCompletionAudioEnded);
    this.enjoyFilmPopup = document.getElementById('enjoy-film-popup');
    this.enjoyFilmButton = document.getElementById('enjoy-film-confirm');
    this.cinemaRigStart = null;
    this.cinemaRigEnd = null;
    this.cinemaCameraStart = null;
    this.cinemaCameraEnd = null;
    this.cinemaLookTarget = null;
    this.cinemaLookStartYaw = 0;
    this.cinemaLookStartPitch = 0;
    this.cinemaLookEndYaw = 0;
    this.cinemaLookEndPitch = 0;
    this.hint = document.getElementById('gameplay-hint');
    this.crosshair = document.getElementById('crosshair');
    this.doorPopup = document.getElementById('door-confirmation-dialog');
    this.furniturePopup = document.getElementById('f-interaction-popup');
    this.doorPopupHadPointerLock = false;
    this.onEnjoyFilmClick = () => this.beginCinemaSequence();
    this.enjoyFilmButton?.addEventListener('click', this.onEnjoyFilmClick);
    if (this.panel) document.body.appendChild(this.panel);
    this.onKeyDown = event => {
      if (this.completionPopup && !this.completionPopup.hidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (this.cinemaPhase === 'cinematic') return;
      if (document.body.classList.contains('is-start-menu-open')) return;
      if (this.doorPopup && !this.doorPopup.hidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.code === 'Escape') this.closeDoorPopup();
        return;
      }
      const panelOpen = !!this.panel && !this.panel.hidden;
      const target = this.activeTarget;
      if (panelOpen && event.code === 'Escape') {
        event.preventDefault();
        this.applyAction('close');
        return;
      }
      if (event.target instanceof HTMLElement &&
          event.target.closest('input, select, textarea, button, [contenteditable="true"]')) return;
      if (event.code === 'KeyF') {
        if (event.repeat) return;
        event.preventDefault();
        if (panelOpen && target?.kind === 'lamp') this.stepBrightness(1);
        else if (panelOpen && target?.kind === 'ac' && this.acInspected) {
          this.audioState.acOn = !this.audioState.acOn;
          this.audioState.acError = false;
          this.syncACAudio();
          this.renderPanel();
          this.refreshScores();
        } else this.interact();
        return;
      }
      if (event.repeat && (event.code === 'KeyQ' || event.code === 'KeyR')) return;
      if (panelOpen && event.target instanceof HTMLInputElement && event.code.startsWith('Arrow')) {
        event.stopImmediatePropagation();
        return;
      }
      if (!panelOpen || (event.target instanceof HTMLElement && event.target.tagName === 'INPUT')) return;
      if (target?.kind === 'speaker' && event.code === 'KeyQ') {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.rotateSpeaker(-15);
      } else if (target?.kind === 'speaker' && event.code === 'KeyR') {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.rotateSpeaker(15);
      } else if (['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'].includes(event.code)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const step = event.code === 'ArrowLeft' || event.code === 'ArrowDown' ? -1 : 1;
        if (target?.kind === 'lamp') this.stepBrightness(step);
        else if (target?.kind === 'speaker') this.adjustVolume(step * 5);
        else if (target?.kind === 'ac') this.stepACMode(step);
      }
    };
    this.onPanelClick = event => {
      const button = event.target.closest('button[data-action]');
      if (!button || !this.panel.contains(button)) return;
      event.preventDefault();
      this.applyAction(button.dataset.action, button);
    };
    this.onCanvasClick = event => {
      const canvas = this.el.canvas;
      const isPointerLocked = document.pointerLockElement === canvas;
      if (
        !canvas ||
        (!isPointerLocked && event.target !== canvas) ||
        document.body.classList.contains('is-start-menu-open') ||
        this.cinemaPhase === 'cinematic' ||
        (this.doorPopup && !this.doorPopup.hidden)
      ) return;

      const loader = this.el.components['auto-furniture-loader'];
      const door = loader?.placedModels.find(item => item.role.type === 'door' && item.collider);
      if (!door?.collider) return;

      const camera = document.getElementById('player-camera')?.getObject3D('camera');
      if (!camera) return;

      const bounds = canvas.getBoundingClientRect();
      const pointer = isPointerLocked
        ? new THREE.Vector2(0, 0)
        : new THREE.Vector2(
            ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
            -((event.clientY - bounds.top) / bounds.height) * 2 + 1
          );
      const raycaster = new THREE.Raycaster();
      this.el.object3D.updateMatrixWorld(true);
      raycaster.setFromCamera(pointer, camera);
      const collider = door.collider;
      const doorBox = new THREE.Box3(
        new THREE.Vector3(collider.minX, collider.minY, collider.minZ),
        new THREE.Vector3(collider.maxX, collider.maxY, collider.maxZ)
      );
      if (!raycaster.ray.intersectBox(doorBox, new THREE.Vector3())) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      this.openDoorPopup();
    };
    this.onDoorPopupClick = event => {
      const button = event.target.closest('button[data-action]');
      if (!button || !this.doorPopup?.contains(button)) return;
      event.preventDefault();
      if (button.dataset.action === 'door-confirm') {
        window.location.assign(ERGOSIM_URL);
      } else {
        this.closeDoorPopup(true);
      }
    };
    this.onPanelInput = event => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== 'range') return;
      const value = Number(input.value);
      if (input.dataset.temperatureKey === 'acTemperature') {
        this.setACTemperature(value);
        const output = input.parentElement.querySelector('output');
        if (output) output.value = `${this.getACTemperature()}°C`;
        return;
      }
      if (!input.dataset.volumeKey) return;
      this.setVolume(input.dataset.volumeKey, value);
      const output = input.parentElement.querySelector('output');
      if (output) output.value = `${value}%`;
    };
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('click', this.onCanvasClick, true);
    this.panel?.addEventListener('click', this.onPanelClick);
    this.panel?.addEventListener('input', this.onPanelInput);
    this.doorPopup?.addEventListener('click', this.onDoorPopupClick);
    this.applyLighting();
    this.renderMission(this.getMissionObjectives(), false);
  },

  initTVMedia() {
    this.tvMedia = [
      {videoUrl: tvVideoOneUrl, audioUrl: tvAudioOneUrl},
      {videoUrl: tvVideoTwoUrl, audioUrl: tvAudioTwoUrl}
    ];
    this.tvMediaIndex = -1;
    this.tvVideo = document.createElement('video');
    this.tvVideo.preload = 'auto';
    this.tvVideo.loop = true;
    this.tvVideo.muted = true;
    this.tvVideo.defaultMuted = true;
    this.tvVideo.volume = 0;
    this.tvVideo.playsInline = true;
    this.tvVideo.setAttribute('playsinline', '');
    this.tvVideo.setAttribute('muted', '');
    this.tvVideo.setAttribute('aria-hidden', 'true');
    this.tvVideoCanvas = document.createElement('canvas');
    this.tvVideoCanvas.width = 1024;
    this.tvVideoCanvas.height = 576;
    this.tvVideoCanvasContext = this.tvVideoCanvas.getContext('2d');
    this.tvVideoCanvasContext.fillStyle = '#000000';
    this.tvVideoCanvasContext.fillRect(0, 0, this.tvVideoCanvas.width, this.tvVideoCanvas.height);
    this.tvVideoTexture = new THREE.CanvasTexture(this.tvVideoCanvas);
    this.tvVideoTexture.colorSpace = THREE.SRGBColorSpace;
    this.tvVideoTexture.flipY = true;
    this.tvVideoTexture.generateMipmaps = false;
    this.tvVideoFrameTime = -1;
    this.tvScreenMaterial = new THREE.MeshBasicMaterial({
      map: this.tvVideoTexture,
      side: THREE.DoubleSide,
      toneMapped: false
    });
    this.tvVideoBuffering = false;
    this.tvVideoStarting = false;
    this.tvAudioStarting = false;
    this.tvAudioContextStarting = false;
    this.tvVideoNeedsGesture = false;
    this.tvAudioNeedsGesture = false;

    this.tvAudio = document.createElement('audio');
    this.tvAudio.preload = 'auto';
    this.tvAudio.loop = true;
    this.tvAudio.crossOrigin = 'anonymous';
    this.tvAudioContext = this.acAudioContext;
    this.tvAudioSource = this.tvAudioContext.createMediaElementSource(this.tvAudio);
    this.tvSpeakerAudio = {};
    for (const side of ['left', 'right']) {
      const gain = this.tvAudioContext.createGain();
      const panner = this.tvAudioContext.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.25;
      panner.maxDistance = 18;
      panner.rolloffFactor = 0.85;
      this.tvAudioSource.connect(gain);
      gain.connect(panner);
      panner.connect(this.tvAudioContext.destination);
      this.tvSpeakerAudio[side] = {gain, panner};
    }
    this.syncSpeakerAudioGains();
  },

  initSpatialAudioSources() {
    if (!this.tvAudioContext) return;
    try {
      this.acAudioSource = this.tvAudioContext.createMediaElementSource(this.acAudio);
      this.acGain = this.tvAudioContext.createGain();
      this.acGain.gain.value = SPATIAL_AUDIO_CONFIG.ac.volume;
      this.acPanner = this.tvAudioContext.createPanner();
      this.acPanner.panningModel = 'HRTF';
      this.acPanner.distanceModel = 'inverse';
      this.acPanner.refDistance = SPATIAL_AUDIO_CONFIG.ac.refDistance;
      this.acPanner.maxDistance = SPATIAL_AUDIO_CONFIG.ac.maxDistance;
      this.acPanner.rolloffFactor = SPATIAL_AUDIO_CONFIG.ac.rolloffFactor;
      this.acAudioSource.connect(this.acGain);
      this.acGain.connect(this.acPanner);
      this.acPanner.connect(this.tvAudioContext.destination);
    } catch (e) {
      console.warn('[gameplay] Could not connect AC audio to spatial panner.', e);
    }

    try {
      this.phoneAudioSource = this.tvAudioContext.createMediaElementSource(this.phoneAudio);
      this.phoneGain = this.tvAudioContext.createGain();
      this.phoneGain.gain.value = SPATIAL_AUDIO_CONFIG.phone.volume;
      this.phonePanner = this.tvAudioContext.createPanner();
      this.phonePanner.panningModel = 'HRTF';
      this.phonePanner.distanceModel = 'inverse';
      this.phonePanner.refDistance = SPATIAL_AUDIO_CONFIG.phone.refDistance;
      this.phonePanner.maxDistance = SPATIAL_AUDIO_CONFIG.phone.maxDistance;
      this.phonePanner.rolloffFactor = SPATIAL_AUDIO_CONFIG.phone.rolloffFactor;
      this.phoneAudioSource.connect(this.phoneGain);
      this.phoneGain.connect(this.phonePanner);
      this.phonePanner.connect(this.tvAudioContext.destination);
    } catch (e) {
      console.warn('[gameplay] Could not connect Phone audio to spatial panner.', e);
    }
  },

  ensureAudioContextRunning() {
    if (this.tvAudioContext && this.tvAudioContext.state === 'suspended') {
      this.tvAudioContext.resume().catch(() => {});
    }
  },

  selectTVMedia(index) {
    if (!this.tvVideo || !this.tvAudio || !this.tvMedia?.length) return;
    this.tvMediaIndex = ((index % this.tvMedia.length) + this.tvMedia.length) % this.tvMedia.length;
    const media = this.tvMedia[this.tvMediaIndex];
    this.tvVideo.pause();
    this.tvAudio.pause();
    this.tvVideoStarting = false;
    this.tvAudioStarting = false;
    this.tvVideo.src = media.videoUrl;
    this.tvAudio.src = media.audioUrl;
    this.tvVideo.currentTime = 0;
    this.tvAudio.currentTime = 0;
    this.tvVideo.load();
    this.tvAudio.load();
  },

  toggleTVPower() {
    if (!this.audioState.tvOn) {
      this.selectTVMedia(this.tvMediaIndex + 1);
    }
    this.audioState.tvOn = !this.audioState.tvOn;
    this.updateTVAppearance();
    this.syncTVPlayback();
  },

  syncTVPlayback(forceAudioSeek = false) {
    if (!this.tvVideo || !this.tvAudio) return;
    // The WebM is a visual surface; only the matching AAC enters the speaker audio graph.
    this.tvVideo.muted = true;
    this.tvVideo.defaultMuted = true;
    this.tvVideo.volume = 0;

    if (!this.audioState.tvOn) {
      this.tvVideo.pause();
      this.tvAudio.pause();
      this.tvAudio.playbackRate = 1;
      if (this.tvVideo.readyState >= HTMLMediaElement.HAVE_METADATA && this.tvVideo.currentTime > 0.01) this.tvVideo.currentTime = 0;
      if (this.tvAudio.readyState >= HTMLMediaElement.HAVE_METADATA && this.tvAudio.currentTime > 0.01) this.tvAudio.currentTime = 0;
      return;
    }
    if (document.hidden) {
      this.tvVideo.pause();
      this.tvAudio.pause();
      return;
    }
    this.resumeTVAudioContext();

    if (this.tvVideo.paused) {
      this.tvAudio.pause();
      if (this.tvVideoNeedsGesture || this.tvVideoStarting) return;
      this.tvVideoStarting = true;
      let playRequest;
      try {
        playRequest = this.tvVideo.play();
      } catch (error) {
        this.tvVideoStarting = false;
        this.handleTVPlayError(error, 'video');
        return;
      }
      Promise.resolve(playRequest)
        .then(() => {
          if (!this.audioState.tvOn || document.hidden) {
            this.tvVideo.pause();
            return;
          }
          this.syncTVPlayback();
        })
        .catch(error => this.handleTVPlayError(error, 'video'))
        .finally(() => {
          this.tvVideoStarting = false;
        });
      return;
    }

    if (
      this.tvVideo.seeking ||
      this.tvVideoBuffering ||
      this.tvVideo.readyState < HTMLMediaElement.HAVE_FUTURE_DATA
    ) {
      this.tvAudio.pause();
      return;
    }

    if (this.tvAudio.readyState < HTMLMediaElement.HAVE_METADATA) return;
    this.syncTVAudioClock(forceAudioSeek);
    if (this.tvAudioContext.state !== 'running') return;
    if (this.tvAudio.paused && !this.tvAudioNeedsGesture && !this.tvAudioStarting) {
      this.startTVAudio();
    }
  },

  resumeTVAudioContext() {
    if (
      this.tvAudioContext.state === 'running' ||
      this.tvAudioContext.state === 'closed' ||
      this.tvAudioContextStarting ||
      this.tvAudioNeedsGesture
    ) return;
    this.tvAudioContextStarting = true;
    let resumeRequest;
    try {
      resumeRequest = this.tvAudioContext.resume();
    } catch (error) {
      this.tvAudioContextStarting = false;
      this.handleTVPlayError(error, 'audio');
      return;
    }
    Promise.resolve(resumeRequest)
      .then(() => {
        if (this.audioState.tvOn && !this.tvVideo.paused && !document.hidden) this.syncTVPlayback();
      })
      .catch(error => this.handleTVPlayError(error, 'audio'))
      .finally(() => { this.tvAudioContextStarting = false; });
  },

  startTVAudio() {
    if (
      !this.audioState.tvOn ||
      this.tvVideo.paused ||
      this.tvVideo.seeking ||
      this.tvVideoBuffering ||
      this.tvAudio.readyState < HTMLMediaElement.HAVE_METADATA ||
      this.tvAudioStarting
    ) return;

    this.tvAudioStarting = true;
    this.syncTVAudioClock(true);
    let resumeRequest;
    let playRequest;
    try {
      resumeRequest = this.tvAudioContext.state === 'suspended'
        ? this.tvAudioContext.resume()
        : Promise.resolve();
      playRequest = this.tvAudio.play();
    } catch (error) {
      this.tvAudioStarting = false;
      this.handleTVPlayError(error, 'audio');
      return;
    }

    Promise.all([resumeRequest, playRequest])
      .then(() => {
        if (!this.audioState.tvOn || this.tvVideo.paused || document.hidden) {
          this.tvAudio.pause();
          return;
        }
        this.tvAudioNeedsGesture = false;
        this.syncTVAudioClock(true);
      })
      .catch(error => this.handleTVPlayError(error, 'audio'))
      .finally(() => {
        this.tvAudioStarting = false;
      });
  },

  handleTVPlayError(error, media) {
    if (error?.name === 'AbortError') return;
    if (media === 'video') this.tvVideoNeedsGesture = true;
    else this.tvAudioNeedsGesture = true;
    if (error?.name === 'NotAllowedError' || this.tvAudioContext?.state === 'suspended') {
      return;
    }
    console.error(`[gameplay] TV ${media} playback could not be started.`, error);
  },

  getTVAudioTime() {
    const videoTime = Number.isFinite(this.tvVideo?.currentTime) ? this.tvVideo.currentTime : 0;
    const duration = this.tvAudio?.duration;
    if (!Number.isFinite(duration) || duration <= 0) return videoTime;
    return videoTime % duration;
  },

  syncTVAudioClock(force = false) {
    if (this.tvAudio.readyState < HTMLMediaElement.HAVE_METADATA) return;
    const duration = this.tvAudio.duration;
    const target = this.getTVAudioTime();
    let drift = this.tvAudio.currentTime - target;
    if (Number.isFinite(duration) && duration > 0) {
      if (drift > duration / 2) drift -= duration;
      else if (drift < -duration / 2) drift += duration;
    }

    if (force || Math.abs(drift) > 0.28) {
      this.tvAudio.currentTime = target;
      this.tvAudio.playbackRate = 1;
    } else if (Math.abs(drift) > 0.045) {
      this.tvAudio.playbackRate = Math.max(0.95, Math.min(1.05, 1 - drift * 0.18));
    } else {
      this.tvAudio.playbackRate = 1;
    }
  },

  syncSpeakerAudioGains() {
    if (!this.tvSpeakerAudio || !this.audioState) return;
    for (const side of ['left', 'right']) {
      const enabled = this.audioState[side === 'left' ? 'speakerLeftOn' : 'speakerRightOn'];
      const volume = this.audioState[side === 'left' ? 'speakerLeftVolume' : 'speakerRightVolume'];
      const gain = this.tvSpeakerAudio[side]?.gain?.gain;
      if (gain) gain.value = enabled ? Math.min(volume / 70, 100 / 70) : 0;
    }
  },

  syncSpeakerAudioPositions() {
    if (!this.tvAudioContext || !this.tvSpeakerAudio) return;
    const listener = this.tvAudioContext.listener;
    const cameraEntity = document.getElementById('player-camera');
    const camera = cameraEntity?.getObject3D('camera') || cameraEntity?.object3D;
    if (camera) {
      const position = camera.getWorldPosition(new THREE.Vector3());
      const forward = camera.getWorldDirection(new THREE.Vector3());
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
      if (listener.positionX) {
        listener.positionX.value = position.x;
        listener.positionY.value = position.y;
        listener.positionZ.value = position.z;
        listener.forwardX.value = forward.x;
        listener.forwardY.value = forward.y;
        listener.forwardZ.value = forward.z;
        listener.upX.value = up.x;
        listener.upY.value = up.y;
        listener.upZ.value = up.z;
      } else {
        listener.setPosition(position.x, position.y, position.z);
        listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      }
    }

    for (const item of this.getRuntimeModelItems().filter(model => model.role === 'speaker')) {
      const nodes = this.tvSpeakerAudio[this.getSpeakerSide(item)];
      if (!nodes?.panner || !item.entity?.object3D) continue;
      if (!item.audioLocalPosition) item.audioLocalPosition = this.getEntityLocalBoundsCenter(item.entity);
      const position = item.audioLocalPosition?.clone() || new THREE.Vector3();
      item.entity.object3D.localToWorld(position);
      const panner = nodes.panner;
      if (panner.positionX) {
        panner.positionX.value = position.x;
        panner.positionY.value = position.y;
        panner.positionZ.value = position.z;
      } else {
        panner.setPosition(position.x, position.y, position.z);
      }
    }

    if (this.acPanner) {
      const acEntity = this.el.querySelector('#ac, [data-model-role="air-conditioner"]');
      if (acEntity?.object3D) {
        if (!this.acAudioLocalPosition) this.acAudioLocalPosition = this.getEntityLocalBoundsCenter(acEntity);
        const position = this.acAudioLocalPosition?.clone() || new THREE.Vector3();
        acEntity.object3D.localToWorld(position);
        if (this.acPanner.positionX) {
          this.acPanner.positionX.value = position.x;
          this.acPanner.positionY.value = position.y;
          this.acPanner.positionZ.value = position.z;
        } else {
          this.acPanner.setPosition(position.x, position.y, position.z);
        }
      }
    }

    if (this.phonePanner) {
      const phoneEntity = this.el.querySelector('#TELEPHONE');
      if (phoneEntity?.object3D) {
        if (!this.phoneAudioLocalPosition) this.phoneAudioLocalPosition = this.getEntityLocalBoundsCenter(phoneEntity);
        const position = this.phoneAudioLocalPosition?.clone() || new THREE.Vector3();
        phoneEntity.object3D.localToWorld(position);
        if (this.phonePanner.positionX) {
          this.phonePanner.positionX.value = position.x;
          this.phonePanner.positionY.value = position.y;
          this.phonePanner.positionZ.value = position.z;
        } else {
          this.phonePanner.setPosition(position.x, position.y, position.z);
        }
      }
    }
  },

  configureTVVideoSurface(item) {
    const mesh = item.tvScreenMesh;
    const originalGeometry = mesh.geometry;
    const originalUV = originalGeometry.attributes.uv;
    if (!originalUV || originalUV.count === 0) {
      console.error('[gameplay] The TV screen mesh has no UV coordinates.');
      return;
    }

    let minU = Infinity;
    let minV = Infinity;
    let maxU = -Infinity;
    let maxV = -Infinity;
    for (let index = 0; index < originalUV.count; index++) {
      minU = Math.min(minU, originalUV.getX(index));
      minV = Math.min(minV, originalUV.getY(index));
      maxU = Math.max(maxU, originalUV.getX(index));
      maxV = Math.max(maxV, originalUV.getY(index));
    }
    if (maxU <= minU || maxV <= minV) {
      console.error('[gameplay] The TV screen mesh has invalid UV coordinates.');
      return;
    }

    const geometry = originalGeometry.clone();
    const normalizedUV = [];
    for (let index = 0; index < originalUV.count; index++) {
      normalizedUV.push(
        (originalUV.getX(index) - minU) / (maxU - minU),
        (originalUV.getY(index) - minV) / (maxV - minV)
      );
    }
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(normalizedUV, 2));
    geometry.computeBoundingBox();
    const screenSize = geometry.boundingBox.getSize(new THREE.Vector3());
    if (screenSize.x <= 0 || screenSize.y <= 0) {
      geometry.dispose();
      console.error('[gameplay] The TV screen mesh has invalid dimensions.');
      return;
    }

    item.tvOriginalScreenGeometry = originalGeometry;
    item.tvVideoScreenGeometry = geometry;
    mesh.geometry = geometry;
    this.tvVideoCanvas.width = 1024;
    this.tvVideoCanvas.height = Math.max(1, Math.round(1024 * screenSize.y / screenSize.x));
    this.tvVideoCanvasContext.fillStyle = '#000000';
    this.tvVideoCanvasContext.fillRect(0, 0, this.tvVideoCanvas.width, this.tvVideoCanvas.height);
    this.tvVideoTexture.needsUpdate = true;
    this.tvVideoFrameTime = -1;
  },

  updateTVVideoFrame() {
    const video = this.tvVideo;
    if (
      !this.audioState.tvOn ||
      video.paused ||
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      !video.videoWidth ||
      !video.videoHeight ||
      video.currentTime === this.tvVideoFrameTime
    ) return;

    const canvas = this.tvVideoCanvas;
    const scale = Math.min(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
    const width = video.videoWidth * scale;
    const height = video.videoHeight * scale;
    this.tvVideoCanvasContext.fillStyle = '#000000';
    this.tvVideoCanvasContext.fillRect(0, 0, canvas.width, canvas.height);
    this.tvVideoCanvasContext.drawImage(
      video,
      (canvas.width - width) / 2,
      (canvas.height - height) / 2,
      width,
      height
    );
    this.tvVideoTexture.needsUpdate = true;
    this.tvVideoFrameTime = video.currentTime;
  },

  tick(time) {
    this.lastGameplayTime = time;
    this.updateTVVideoFrame();
    const editor = this.el.components['furniture-editor'];
    const loader = this.el.components['auto-furniture-loader'];
    if (!this.readyForScoring(editor, loader)) {
      this.hint.textContent = 'Menyiapkan objek ruangan...';
      this.crosshair?.classList.remove('is-target');
      return;
    }
    this.scoringReady = true;
    this.updateMissionProgress(time);
    const tv = this.getRuntimeModelItems(loader).find(item => item.role === 'tv') ||
      editor.items.find(item => item.role === 'tv');
    if (tv && tv !== this.appliedTV) {
      this.updateTVAppearance(tv);
      this.appliedTV = tv;
    }
    this.syncTVPlayback();
    this.syncSpeakerAudioPositions();

    if (time - this.lastTargetCheck < 80) return;
    this.lastTargetCheck = time;
    const target = this.findTarget();
    if (!this.panel || this.panel.hidden) this.activeTarget = target;
    this.crosshair?.classList.toggle('is-target', !!target);
    this.hint.textContent = this.rotationBlockedUntil > performance.now()
      ? this.activeTarget?.kind === 'sofa' || this.activeTarget?.kind === 'coffee-table'
        ? 'Furniture tidak dapat diputar karena ruang putarnya terhalang.'
        : 'Rotasi dihentikan agar speaker tidak menembus furnitur.'
      : this.moveItem
        ? 'WASD untuk menggeser · Q/R untuk memutar · F untuk menyelesaikan penataan'
        : target
          ? `Tekan F untuk berinteraksi · ${target.label}`
          : '';
    this.applyLighting();
    this.updateCinemaExperience();
  },

  readyForScoring(editor, loader) {
    const shell = this.el.components['room-shell'];
    const models = loader?.placedModels || [];
    const speakerCount = models.filter(item => item.role.type === 'speaker').length;
    return !!editor?.ready &&
      !!loader?.started &&
      !loader.loading &&
      loader.queue.length === 0 &&
      editor.items.some(item => item.role === 'sofa') &&
      models.some(item => item.role.type === 'tv') &&
      speakerCount >= 2 &&
      editor.items.some(item => item.id === 'MEJA') &&
      shell?.colliders.some(collider => collider.id === 'TELEPHONE');
  },

  getRuntimeModelItems(loader = this.el.components['auto-furniture-loader']) {
    return (loader?.placedModels || [])
      .filter(model => ['tv', 'speaker'].includes(model.role.type))
      .map(model => {
        let item = this.runtimeItems.get(model.entity);
        if (!item) {
          item = {
            id: model.entity.id,
            label: model.role.type === 'tv'
              ? 'TV'
              : model.side === 'right' ? 'Speaker Kanan' : 'Speaker Kiri',
            role: model.role.type,
            entity: model.entity,
            transform: model.entity,
            collider: model.collider,
            side: model.side,
            materials: this.collectMaterialStates(model.root)
          };
          this.runtimeItems.set(model.entity, item);
        }
        return item;
      });
  },

  collectMaterialStates(root) {
    const materials = [];
    root?.traverse(object => {
      if (!object.isMesh) return;
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) {
        if (!material || materials.some(state => state.material === material)) continue;
        materials.push({
          material,
          color: material.color?.clone(),
          emissive: material.emissive?.clone(),
          emissiveIntensity: material.emissiveIntensity
        });
      }
    });
    return materials;
  },

  getLightingScore() {
    return this.lightOn ? LIGHTING_SCORES[this.brightness] : 20;
  },

  getComfortScore() {
    const temperatureStatus = this.getTemperatureStatus();
    if (temperatureStatus === 'Nyaman') return 100;
    if (temperatureStatus === 'Agak Dingin' || temperatureStatus === 'Agak Panas') return 75;
    return 40;
  },

  getACTemperature() {
    const temperature = this.audioState?.acTemperature;
    return Number.isFinite(temperature) ? temperature : 24;
  },

  getTemperatureStatus() {
    const temperature = this.getACTemperature();
    if (temperature <= 19) return 'Kedinginan';
    if (temperature <= 21) return 'Agak Dingin';
    if (temperature <= 25) return 'Nyaman';
    if (temperature <= 28) return 'Agak Panas';
    return 'Kepanasan';
  },

  getPlayerComfortStatus() {
    const temperature = this.getACTemperature();
    if (temperature <= 21) return 'Kedinginan';
    if (temperature <= 25) return 'Nyaman';
    return 'Kepanasan';
  },

  updateACTemperatureStatus() {
    const temperatureStatus = this.controls?.querySelector('[data-ac-temperature-status]');
    if (temperatureStatus) temperatureStatus.textContent = `Status suhu: ${this.getTemperatureStatus()}`;
    const playerStatus = this.controls?.querySelector('[data-player-comfort-status]');
    if (playerStatus) playerStatus.textContent = `Kondisi pemain: ${this.getPlayerComfortStatus()}`;
  },

  setACTemperature(value) {
    if (!Number.isFinite(value) || !this.audioState) return;
    this.audioState.acTemperature = Math.max(16, Math.min(30, Math.round(value)));
    this.updateACTemperatureStatus();
    this.refreshScores();
  },

  findTarget() {
    const editor = this.el.components['furniture-editor'];
    const camera = document.getElementById('player-camera');
    if (!editor || !camera) return null;

    this.el.object3D.updateMatrixWorld(true);
    const origin = camera.object3D.getWorldPosition(new THREE.Vector3());
    const cameraObject = camera.getObject3D('camera');
    const direction = cameraObject
      ? cameraObject.getWorldDirection(new THREE.Vector3())
      : camera.object3D.getWorldDirection(new THREE.Vector3()).negate();
    const ray = new THREE.Ray(origin, direction);
    let nearest = null;
    let nearestDistance = Infinity;

    const consider = (target, box, maxDistance = 3.5) => {
      if (!box || box.isEmpty()) return;
      const hit = ray.intersectBox(box, new THREE.Vector3());
      if (!hit) return;
      const distance = origin.distanceTo(hit);
      if (distance < maxDistance && distance < nearestDistance) {
        nearest = target;
        nearestDistance = distance;
      }
    };

    for (const item of editor.items) {
      let kind = null;
      if (item.id === 'MEJA') kind = 'coffee-table';
      else if (item.role === 'sofa') kind = 'sofa';
      else if (item.role === 'speaker') kind = 'speaker';
      else if (item.role === 'tv') kind = 'tv';
      else if (item.role === 'lamp') kind = 'lamp';
      if (!kind || !item.collider) continue;
      consider(
        {kind, label: kind === 'coffee-table' ? 'Meja Depan TV' : item.label, item},
        new THREE.Box3(
          new THREE.Vector3(item.collider.minX, item.collider.minY, item.collider.minZ),
          new THREE.Vector3(item.collider.maxX, item.collider.maxY, item.collider.maxZ)
        )
      );
    }

    for (const item of this.getRuntimeModelItems()) {
      if (!item.collider) continue;
      consider(
        {kind: item.role === 'speaker' ? 'speaker' : 'tv', label: item.label, item},
        new THREE.Box3(
          new THREE.Vector3(item.collider.minX, item.collider.minY, item.collider.minZ),
          new THREE.Vector3(item.collider.maxX, item.collider.maxY, item.collider.maxZ)
        )
      );
    }

    const door = this.el.components['auto-furniture-loader']?.placedModels
      .find(item => item.role.type === 'door' && item.collider);
    if (door?.collider) {
      consider(
        {kind: 'door', label: 'Pintu', item: door},
        new THREE.Box3(
          new THREE.Vector3(door.collider.minX, door.collider.minY, door.collider.minZ),
          new THREE.Vector3(door.collider.maxX, door.collider.maxY, door.collider.maxZ)
        ),
        Infinity
      );
    }

    const entityTargets = [
      {selector: '#saklar, [data-model-role="switch"]', kind: 'switch', label: 'Saklar Lampu'},
      {selector: '#ac, [data-model-role="air-conditioner"]', kind: 'ac', label: 'AC'},
      {selector: '#lampugantung, [data-model-role="ceiling-lamp"]', kind: 'lamp', label: 'Lampu Plafon'},
      {selector: '#TELEPHONE', kind: 'phone', label: 'Telepon'}
    ];
    for (const descriptor of entityTargets) {
      const entity = this.el.querySelector(descriptor.selector);
      if (!entity?.object3D) continue;
      const mesh = entity.getObject3D('mesh');
      if (!mesh) continue;
      const box = new THREE.Box3().setFromObject(mesh);
      consider({kind: descriptor.kind, label: descriptor.label, entity}, box);
    }

    return nearest;
  },

  openDoorPopup() {
    if (!this.doorPopup) return;
    this.doorPopupHadPointerLock = document.pointerLockElement === this.el.canvas;
    if (this.doorPopupHadPointerLock) {
      document.getElementById('player-rig')
        ?.components['fps-controls']?.desktopController?.exitPointerLock();
      if (document.pointerLockElement) document.exitPointerLock();
    }
    this.doorPopup.hidden = false;
    this.doorPopup.querySelector('button[data-action="door-confirm"]')?.focus();
  },

  closeDoorPopup(restorePointerLock = false) {
    if (!this.doorPopup) return;
    this.doorPopup.hidden = true;
    if (restorePointerLock && this.doorPopupHadPointerLock) {
      document.getElementById('player-rig')
        ?.components['fps-controls']?.desktopController?.requestPointerLock();
    }
    this.doorPopupHadPointerLock = false;
  },

  interact() {
    if (!this.scoringReady) return;
    const editor = this.el.components['furniture-editor'];
    if (editor?.grabbedItem) {
      editor.toggleGrab();
      this.moveItem = null;
      this.renderPanel();
      return;
    }

    const target = this.findTarget();
    if (!target) return;
    this.activeTarget = target;
    if (target.kind === 'door') {
      this.openDoorPopup();
      return;
    }
    if (target.kind === 'sofa' || target.kind === 'coffee-table') {
      if (!target.item || !editor) return;
      if (this.panel && !this.panel.hidden) this.applyAction('close');
      editor.nearbyItem = target.item;
      editor.toggleGrab();
      this.moveItem = editor.grabbedItem === target.item ? target.item : null;
      return;
    }

    if (['switch', 'tv', 'phone'].includes(target.kind)) {
      if (this.panel && !this.panel.hidden) this.applyAction('close');
      if (target.kind === 'switch') this.toggleLight();
      else if (target.kind === 'tv') this.toggleTVPower();
      else {
        this.audioState.phoneOn = !this.audioState.phoneOn;
        this.syncPhoneAudio();
      }
      this.refreshScores();
      return;
    }

    if (target.kind === 'speaker') this.inspectedSpeakers.add(this.getSpeakerSide(target.item));
    if (target.kind === 'ac' && !this.acInspected) this.acInspected = true;
    this.openPanel(target);
    this.refreshScores();
    this.renderPanel();
  },

  onFurniturePlaced() {
    this.moveItem = null;
    if (!this.scoringReady || this.gameCompleted || this.missionIndex !== MISSION_COUNT - 1) return;
    this.refreshScores();
    this.updateMissionProgress(this.lastGameplayTime);
  },

  completeGame() {
    if (this.gameCompleted) return;
    this.gameCompleted = true;
    this.cinemaPhase = 'positioning';
    if (this.panel) this.panel.hidden = true;
    document.body.classList.remove('is-interaction-panel-open');
    this.panelHadPointerLock = false;
    this.closeDoorPopup();
    if (this.enjoyFilmPopup) this.enjoyFilmPopup.hidden = true;
    if (this.furniturePopup) {
      this.furniturePopup.hidden = true;
      const editor = this.el.components['furniture-editor'];
      if (editor) editor.fPopupHadPointerLock = false;
    }
    this.hint.textContent = '';
    document.body.classList.add('is-game-completed');

    if (this.completionPopup) {
      this.completionPopup.hidden = false;
      this.completionPopup.focus({preventScroll: true});
    } else {
      console.error('[gameplay] The game-completion popup is missing.');
    }

    this.completionAudio.currentTime = 0;
    try {
      this.completionAudio.play().catch(error => this.handleCompletionAudioError(error));
    } catch (error) {
      this.handleCompletionAudioError(error);
    }
    document.getElementById('player-rig')
      ?.components['fps-controls']?.desktopController?.exitPointerLock();
  },

  handleCompletionAudioError(error) {
    console.error('[gameplay] Completion audio could not be played.', error);
    this.completionPopupFallbackTimeout = window.setTimeout(
      () => this.dismissCompletionPopup(),
      3500
    );
  },

  dismissCompletionPopup() {
    if (this.completionPopup) this.completionPopup.hidden = true;
    if (this.completionPopupFallbackTimeout) {
      window.clearTimeout(this.completionPopupFallbackTimeout);
      this.completionPopupFallbackTimeout = 0;
    }
    document.body.classList.remove('is-game-completed');
    if (this.cinemaPhase === 'prompt') this.enjoyFilmButton?.focus();
    else this.el.canvas?.focus({preventScroll: true});
  },

  openPanel(target) {
    const panelWasOpen = !!this.panel && !this.panel.hidden;
    if (!panelWasOpen) {
      this.panelPreviousFocus = document.activeElement;
      this.panelHadPointerLock = document.pointerLockElement === this.el.canvas;
    }
    this.activeTarget = target;
    if (this.panel) this.panel.hidden = false;
    document.body.classList.add('is-interaction-panel-open');
    if (this.panelHadPointerLock) {
      const desktopController = document.getElementById('player-rig')
        ?.components['fps-controls']?.desktopController;
      if (desktopController) desktopController.exitPointerLock();
      else if (document.pointerLockElement) document.exitPointerLock();
    }
    this.renderPanel();
    this.panel?.querySelector('button[data-action="close"]')?.focus();
  },

  toggleLight() {
    this.lightOn = !this.lightOn;
    this.applyLighting();
    this.refreshScores();
  },

  syncPhoneAudio() {
    if (!this.phoneAudio) return;
    if (
      !this.audioState.phoneOn ||
      !this.gameplayStarted ||
      document.body.classList.contains('is-start-menu-open')
    ) {
      this.phoneAudio.pause();
      this.phoneAudio.currentTime = 0;
      return;
    }
    if (this.phoneAudioStarting || !this.phoneAudio.paused) return;

    this.ensureAudioContextRunning();
    this.phoneAudioStarting = true;
    this.phoneAudio.play().then(() => {
      if (
        !this.audioState.phoneOn ||
        !this.gameplayStarted ||
        document.body.classList.contains('is-start-menu-open')
      ) {
        this.phoneAudio.pause();
        this.phoneAudio.currentTime = 0;
        return;
      }
      document.removeEventListener('pointerdown', this.onPhoneUserGesture, true);
      document.removeEventListener('keydown', this.onPhoneUserGesture, true);
    }).catch(error => {
      if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') {
        console.error('[gameplay] Telephone audio could not be played.', error);
      }
    }).finally(() => {
      this.phoneAudioStarting = false;
    });
  },

  syncACAudio() {
    if (!this.acAudio) return;
    if (
      !this.gameplayStarted ||
      document.body.classList.contains('is-start-menu-open') ||
      !this.audioState.acOn ||
      this.audioState.acMode !== 'turbo'
    ) {
      this.acAudio.pause();
      this.acAudio.currentTime = 0;
      return;
    }
    if (this.acAudioStarting || !this.acAudio.paused) return;

    this.ensureAudioContextRunning();
    this.acAudioStarting = true;
    this.acAudio.play()
      .then(() => {
        if (
          !this.gameplayStarted ||
          document.body.classList.contains('is-start-menu-open') ||
          !this.audioState.acOn ||
          this.audioState.acMode !== 'turbo'
        ) {
          this.acAudio.pause();
          this.acAudio.currentTime = 0;
          return;
        }
        document.removeEventListener('pointerdown', this.onACUserGesture, true);
        document.removeEventListener('keydown', this.onACUserGesture, true);
      })
      .catch(error => {
        if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') {
          console.error('[gameplay] AC audio could not be played.', error);
        }
      })
      .finally(() => {
        this.acAudioStarting = false;
      });
  },

  applyLighting() {
    const lighting = this.el.components['room-point-lighting'];
    if (lighting && lighting.data.ceilingOn !== this.lightOn) {
      this.el.setAttribute('room-point-lighting', 'ceilingOn', this.lightOn);
    }
    if (lighting && lighting.data.interiorOn !== this.lightOn) {
      this.el.setAttribute('room-point-lighting', 'interiorOn', this.lightOn);
    }
    const lights = this.el.querySelectorAll('[data-light-group="ceiling"]');
    for (const light of lights) {
      const settings = light.getAttribute('light');
      if (!settings) continue;
      const intensity = Number(settings.intensity) || 0;
      const base = Number(light.dataset.baseIntensity) || intensity || 2.2;
      const target = this.lightOn ? base * LIGHT_LEVELS[this.brightness] : 0;
      if (Math.abs(intensity - target) > 0.001) light.setAttribute('light', 'intensity', target);
    }
  },

  setVolume(key, value) {
    if (!key || !Object.prototype.hasOwnProperty.call(this.audioState, key) || !Number.isFinite(value)) return;
    this.audioState[key] = Math.max(0, Math.min(100, Math.round(value)));
    this.syncSpeakerAudioGains();
    this.refreshScores();
  },

  refreshScores() {
    if (!this.scoringReady) return;
    const evaluator = this.el.components['ergonomics-evaluator'];
    const editor = this.el.components['furniture-editor'];
    evaluator?.updateScores(editor?.items || []);
  },

  adjustVolume(delta) {
    const target = this.activeTarget;
    if (target?.kind !== 'speaker') return;
    const isLeftSpeaker = target?.item?.side === 'left' ||
      target?.item?.id === 'speaker-left' ||
      target?.item?.id?.includes('kiri');
    const key = isLeftSpeaker ? 'speakerLeftVolume' : 'speakerRightVolume';
    this.setVolume(key, this.audioState[key] + delta);
    const input = this.controls?.querySelector(`[data-volume-key="${key}"]`);
    if (input) {
      input.value = String(this.audioState[key]);
      const output = input.parentElement.querySelector('output');
      if (output) output.value = `${this.audioState[key]}%`;
    }
  },

  getSpeakerSide(item) {
    return item?.side === 'left' || item?.id === 'speaker-left' || item?.id?.includes('kiri')
      ? 'left'
      : 'right';
  },

  stepBrightness(direction) {
    const values = [25, 50, 75, 100];
    const currentIndex = values.indexOf(this.brightness);
    this.setBrightness(values[(currentIndex + direction + values.length) % values.length]);
    this.applyLighting();
    this.renderPanel();
    this.refreshScores();
  },

  stepACMode(direction) {
    const modes = ['off', 'turbo', 'silent'];
    const current = !this.audioState.acOn ? 'off' : this.audioState.acMode;
    const currentIndex = modes.indexOf(current);
    const next = modes[(currentIndex + direction + modes.length) % modes.length];
    this.audioState.acOn = next !== 'off';
    if (next !== 'off') this.audioState.acMode = next;
    this.audioState.acError = false;
    this.syncACAudio();
    this.renderPanel();
    this.refreshScores();
  },

  rotateSpeaker(degrees) {
    const item = this.activeTarget?.item;
    if (item?.role !== 'speaker') return;
    const transform = item.transform.object3D;
    const editor = this.el.components['furniture-editor'];
    const previousPosition = transform.position.clone();
    const previousRotation = transform.rotation.clone();
    const previousRotationY = item.rotationY;
    if (!item.rotationPivot) {
      item.rotationPivot = this.getEntityLocalBoundsCenter(item.entity);
      if (!item.rotationPivot) {
        console.error(`[Gameplay] Could not measure ${item.label} for rotation.`);
        return;
      }
    }

    const parent = transform.parent;
    transform.updateWorldMatrix(true, false);
    const centerBefore = transform.localToWorld(item.rotationPivot.clone());
    transform.rotation.y = THREE.MathUtils.euclideanModulo(
      transform.rotation.y + THREE.MathUtils.degToRad(degrees),
      Math.PI * 2
    );
    transform.updateMatrix();
    transform.updateWorldMatrix(true, false);
    const centerAfter = transform.localToWorld(item.rotationPivot.clone());
    const parentCenterBefore = parent ? parent.worldToLocal(centerBefore) : centerBefore;
    const parentCenterAfter = parent ? parent.worldToLocal(centerAfter) : centerAfter;
    transform.position.add(parentCenterBefore.sub(parentCenterAfter));
    transform.updateMatrix();
    transform.updateWorldMatrix(true, true);

    if (editor?.items.includes(item)) {
      editor.updateFurnitureColliders();
      if (!editor.isValidPlacement(item, item.collider)) {
        transform.position.copy(previousPosition);
        transform.rotation.copy(previousRotation);
        transform.updateMatrix();
        editor.updateFurnitureColliders();
        item.rotationY = previousRotationY;
        this.showRotationBlockedHint();
        return;
      }
    } else if (item.collider && editor?.shell) {
      const bounds = new THREE.Box3().setFromObject(item.entity.getObject3D('mesh') || transform);
      const autoFurniture = this.el.components['auto-furniture-loader'];
      if (typeof autoFurniture?.collidesWithBox !== 'function') {
        console.error('[Gameplay] Speaker rotation requires the auto-furniture collision checker.');
        transform.position.copy(previousPosition);
        transform.rotation.copy(previousRotation);
        transform.updateMatrix();
        transform.updateWorldMatrix(true, true);
        item.rotationY = previousRotationY;
        return;
      }
      const obstacle = editor.shell.colliders.find(collider =>
        collider !== item.collider && autoFurniture.collidesWithBox(bounds, collider)
      );
      if (obstacle) {
        transform.position.copy(previousPosition);
        transform.rotation.copy(previousRotation);
        transform.updateMatrix();
        transform.updateWorldMatrix(true, true);
        item.rotationY = previousRotationY;
        this.showRotationBlockedHint();
        return;
      }
      Object.assign(item.collider, {
        minX: bounds.min.x,
        maxX: bounds.max.x,
        minY: bounds.min.y,
        maxY: bounds.max.y,
        minZ: bounds.min.z,
        maxZ: bounds.max.z
      });
    }

    item.rotationY = transform.rotation.y;
    this.el.object3D.updateMatrixWorld(true);
    this.refreshScores();
  },

  showRotationBlockedHint() {
    this.rotationBlockedUntil = performance.now() + 1600;
    this.hint.textContent = 'Rotasi dihentikan agar speaker tidak menembus furnitur.';
  },

  getEntityLocalBoundsCenter(entity) {
    const transform = entity?.object3D;
    if (!transform) return null;

    transform.updateWorldMatrix(true, true);
    const inverse = transform.matrixWorld.clone().invert();
    const bounds = new THREE.Box3();
    const localMatrix = new THREE.Matrix4();
    const root = entity.getObject3D('mesh') || transform;
    root.traverse(object => {
      if (!object.isMesh || !object.geometry?.attributes?.position) return;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      localMatrix.multiplyMatrices(inverse, object.matrixWorld);
      bounds.union(object.geometry.boundingBox.clone().applyMatrix4(localMatrix));
    });
    return bounds.isEmpty() ? null : bounds.getCenter(new THREE.Vector3());
  },

  updateTVAppearance(item = this.activeTarget?.item) {
    if (!item || item.role !== 'tv') return;
    const root = item.entity?.getObject3D('mesh');
    if (!item.tvScreenMesh && root) {
      root.traverse(object => {
        if (!item.tvScreenMesh && object.isMesh && /^TV[_ ]49Zoll[_ ]Screen1_0$/i.test(object.name)) {
          item.tvScreenMesh = object;
          item.tvOriginalScreenMaterial = object.material;
          this.configureTVVideoSurface(item);
        }
      });
      if (!item.tvScreenMesh && !this.tvScreenWarningShown) {
        this.tvScreenWarningShown = true;
        console.warn('[gameplay] The TV model screen mesh was not found. Expected TV 49Zoll_Screen1_0.');
      }
    }
    if (item.tvScreenMesh) {
      item.tvScreenMesh.material = this.audioState.tvOn
        ? this.tvScreenMaterial
        : item.tvOriginalScreenMaterial;
    }
    for (const state of item.materials) {
      if (!state.material.emissive) continue;
      if (this.audioState.tvOn) {
        state.material.emissive.copy(state.emissive || new THREE.Color('#000000'));
        state.material.emissiveIntensity = Number.isFinite(state.emissiveIntensity) ? state.emissiveIntensity : 1;
      } else {
        state.material.emissive.set('#000000');
        state.material.emissiveIntensity = 0;
      }
      state.material.needsUpdate = true;
    }
  },

  applyAction(action, control = null) {
    const target = this.activeTarget;
    const editor = this.el.components['furniture-editor'];
    switch (action) {
      case 'close':
        if (this.panel) this.panel.hidden = true;
        document.body.classList.remove('is-interaction-panel-open');
        if (this.panelHadPointerLock) {
          document.getElementById('player-rig')
            ?.components['fps-controls']?.desktopController?.requestPointerLock();
        }
        this.panelHadPointerLock = false;
        const focusTarget = this.panelPreviousFocus instanceof HTMLElement &&
          this.panelPreviousFocus !== document.body &&
          this.panelPreviousFocus.isConnected &&
          !this.panel?.contains(this.panelPreviousFocus) &&
          !this.panelPreviousFocus.closest('[hidden]') &&
          getComputedStyle(this.panelPreviousFocus).visibility !== 'hidden'
          ? this.panelPreviousFocus
          : this.el.canvas;
        focusTarget?.focus({preventScroll: true});
        this.panelPreviousFocus = null;
        return;
      case 'brightness':
        this.setBrightness(Number(control?.value || this.brightness));
        this.applyLighting();
        break;
      case 'speaker-rotate-left':
        this.rotateSpeaker(-15);
        break;
      case 'speaker-rotate-right':
        this.rotateSpeaker(15);
        break;
      case 'speaker-power':
        if (target?.item?.side === 'left' || target?.item?.id?.includes('kiri')) {
          this.audioState.speakerLeftOn = !this.audioState.speakerLeftOn;
        } else {
          this.audioState.speakerRightOn = !this.audioState.speakerRightOn;
        }
        break;
      case 'ac-power':
        this.audioState.acOn = !this.audioState.acOn;
        this.audioState.acError = false;
        this.syncACAudio();
        this.renderPanel();
        this.refreshScores();
        break;
      case 'ac-turbo':
        this.audioState.acMode = 'turbo';
        this.audioState.acOn = true;
        this.audioState.acError = false;
        this.syncACAudio();
        this.renderPanel();
        this.refreshScores();
        break;
      case 'ac-silent':
        this.audioState.acMode = 'silent';
        this.audioState.acOn = true;
        this.audioState.acError = false;
        this.syncACAudio();
        this.renderPanel();
        this.refreshScores();
        break;
      case 'furniture-rotate-left':
        if (target?.kind === 'sofa' || target?.kind === 'coffee-table') this.rotateFurnitureInPlace(target.item, -15);
        else editor?.rotateGrabbed(-15);
        break;
      case 'furniture-rotate-right':
        if (target?.kind === 'sofa' || target?.kind === 'coffee-table') this.rotateFurnitureInPlace(target.item, 15);
        else editor?.rotateGrabbed(15);
        break;
    }
    this.syncSpeakerAudioGains();
    this.applyLighting();
    this.renderPanel();
    this.refreshScores();
  },

  rotateFurnitureInPlace(item, degrees) {
    const editor = this.el.components['furniture-editor'];
    if (!['sofa', 'table'].includes(item?.role) || !editor ||
        (editor.grabbedItem && editor.grabbedItem !== item)) return false;
    const transform = item.transform.object3D;
    const previousRotationY = item.rotationY;
    const previousPose = editor.getItemWorldPose(item);
    if (!item.rotationPivotGroup) {
      const pivot = this.getEntityLocalBoundsCenter(item.entity);
      const root = item.entity.getObject3D('mesh');
      if (!pivot || !root) {
        console.error(`[Gameplay] Could not create a rotation pivot for ${item.label}.`);
        return false;
      }

      item.rotationPivotGroup = new THREE.Group();
      item.rotationPivotGroup.position.copy(pivot);
      transform.add(item.rotationPivotGroup);
      item.rotationPivotGroup.attach(root);
    }

    const previousPivotRotation = item.rotationPivotGroup.rotation.y;
    item.rotationPivotGroup.rotation.y += THREE.MathUtils.degToRad(degrees);
    transform.updateWorldMatrix(true, true);
    item.rotationY += THREE.MathUtils.degToRad(degrees);
    editor.updateFurnitureColliders();
    const nextPose = editor.getItemWorldPose(item);

    if (!editor.isPlacementPathValid(item, previousPose, nextPose) ||
        !editor.isValidPlacement(item, item.collider)) {
      item.rotationPivotGroup.rotation.y = previousPivotRotation;
      item.rotationY = previousRotationY;
      transform.updateWorldMatrix(true, true);
      editor.updateFurnitureColliders();
      this.rotationBlockedUntil = performance.now() + 1600;
      return false;
    }

    this.rotationBlockedUntil = 0;
    this.el.object3D.updateMatrixWorld(true);
    if (editor.grabbedItem === item) item.lastValidTransform = editor.captureItemTransform(item);
    this.refreshScores();
    return true;
  },

  setBrightness(value) {
    if (!Object.prototype.hasOwnProperty.call(LIGHTING_SCORES, value)) return;
    if (this.brightness !== value) this.brightnessAdjusted = true;
    this.brightness = value;
  },

  getMissionScores() {
    const scores = this.el.components['ergonomics-evaluator']?.scores || {};
    return {
      noiseControl: scores.noiseControl ?? 30,
      lighting: this.getLightingScore()
    };
  },

  isSpeakerFacingSofa(speaker, sofa) {
    if (!speaker?.transform?.object3D || !speaker.collider || !sofa?.collider) return false;
    const speakerCenter = new THREE.Vector3(
      (speaker.collider.minX + speaker.collider.maxX) / 2,
      (speaker.collider.minY + speaker.collider.maxY) / 2,
      (speaker.collider.minZ + speaker.collider.maxZ) / 2
    );
    const sofaCenter = new THREE.Vector3(
      (sofa.collider.minX + sofa.collider.maxX) / 2,
      (sofa.collider.minY + sofa.collider.maxY) / 2,
      (sofa.collider.minZ + sofa.collider.maxZ) / 2
    );
    const toSofa = sofaCenter.sub(speakerCenter);
    toSofa.y = 0;
    if (toSofa.lengthSq() < 0.001) return false;
    toSofa.normalize();

    const rotation = speaker.transform.object3D.getWorldQuaternion(new THREE.Quaternion());
    const yaw = new THREE.Euler().setFromQuaternion(rotation, 'YXZ').y;
    const facing = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    return facing.dot(toSofa) >= SPEAKER_FACING_DOT;
  },

  getMissionObjectives() {
    const scores = this.getMissionScores();
    const editor = this.el.components['furniture-editor'];
    const sofa = editor?.items.find(item => item.role === 'sofa');
    const speakers = this.missionIndex === 3
      ? this.getRuntimeModelItems().filter(item => item.role === 'speaker')
      : [];
    const leftSpeaker = speakers.find(item => this.getSpeakerSide(item) === 'left');
    const rightSpeaker = speakers.find(item => this.getSpeakerSide(item) === 'right');
    switch (this.missionIndex) {
      case 0:
        return [
          {label: 'Arahkan crosshair ke saklar lampu dan tekan F untuk menyalakan pencahayaan utama.', done: this.lightOn}
        ];
      case 1:
        return [
          {label: 'Arahkan crosshair ke lampu plafon, tekan F, lalu pilih tingkat brightness.', done: this.brightnessAdjusted},
          {label: 'Capai Lighting Score minimal 75.', done: scores.lighting >= 75}
        ];
      case 2:
        return [
          {label: 'Arahkan crosshair ke AC dan tekan F untuk memeriksa pengaturannya.', done: this.acInspected},
          {label: 'Pilih Silent Mode pada panel AC untuk mengurangi kebisingan.', done: this.audioState.acOn && this.audioState.acMode === 'silent'},
          {label: 'Atur suhu AC ke rentang nyaman 22°C–25°C.', done: this.getACTemperature() >= 22 && this.getACTemperature() <= 25}
        ];
      case 3:
        {
          const leftVolume = this.audioState?.speakerLeftVolume;
          const rightVolume = this.audioState?.speakerRightVolume;
          const volumesEqual = Number.isFinite(leftVolume) && Number.isFinite(rightVolume) && leftVolume === rightVolume;
          const volumesWithinLimit = Number.isFinite(leftVolume) && Number.isFinite(rightVolume) &&
            leftVolume >= 0 && rightVolume >= 0 && leftVolume <= 60 && rightVolume <= 60;
          const volumesValid = this.areSpeakerVolumesValid();
          const leftFacing = this.isSpeakerFacingSofa(leftSpeaker, sofa);
          const rightFacing = this.isSpeakerFacingSofa(rightSpeaker, sofa);
          const missionComplete = volumesValid && leftFacing && rightFacing;
          this.logSpeakerMissionDebug({
            leftVolume,
            rightVolume,
            volumesEqual,
            volumesWithinLimit,
            leftFacing,
            rightFacing,
            missionComplete
          });
          return [
            {
              label: 'Samakan volume speaker kiri dan kanan, maksimal 60% untuk masing-masing.',
              done: volumesValid
            },
            {
              label: 'Putar speaker kiri ke arah area sofa dengan tombol Putar atau Q/R.',
              done: leftFacing
            },
            {
              label: 'Putar speaker kanan ke arah area sofa dengan tombol Putar atau Q/R.',
              done: rightFacing
            }
          ];
        }
      case 4:
        return [
          {label: 'Nyalakan TV sebagai media tampilan visual.', done: this.audioState.tvOn},
          {label: 'Matikan telepon jika masih aktif.', done: !this.audioState.phoneOn},
          {label: 'Tingkatkan Noise Control Score hingga minimal 75.', done: scores.noiseControl >= 75}
        ];
      case 5:
        {
          const loader = this.el.components['auto-furniture-loader'];
          const viewingStatus = this.el.components['ergonomics-evaluator']
            ?.getViewingDistanceStatus(editor?.items || [], loader);
          return [
            {
              label: 'Tempatkan coffee table tepat di tengah karpet agar sisa sisi kiri dan kanan seimbang.',
              done: !!viewingStatus?.coffeeTableOnRugCenter
            },
            {
              label: 'Letakkan kembali furniture setelah penataan.',
              done: !editor?.grabbedItem
            }
          ];
        }
      case 6:
        {
          const loader = this.el.components['auto-furniture-loader'];
          const viewingStatus = this.el.components['ergonomics-evaluator']
            ?.getViewingDistanceStatus(editor?.items || [], loader);
          const sofaFacing = !!viewingStatus?.facingTV;
          const distanceIdeal = !!viewingStatus?.distanceIdeal;
          const coffeeTableSuitable = !!viewingStatus?.coffeeTableSuitable;
          const furniturePlaced = !editor?.grabbedItem;
          return [
            {
              label: 'Arahkan sofa ke TV dan sejajarkan titik tengah sofa dengan meja.',
              done: sofaFacing && !!viewingStatus?.sofaTableAligned
            },
            {
              label: 'Atur jarak sofa ke TV ke rentang ideal 3,3–3,8 m.',
              done: distanceIdeal
            },
            {
              label: 'Letakkan meja depan TV di antara TV dan sofa dengan jarak perkiraan agar pengguna bisa masuk ke sela tanpa menabrak meja yang berpotensi menyebabkan cedera.',
              done: coffeeTableSuitable
            },
            {
              label: 'Letakkan kembali furniture setelah penataan.',
              done: furniturePlaced
            }
          ];
        }
      default:
        return [];
    }
  },

  areSpeakerVolumesValid() {
    const left = this.audioState?.speakerLeftVolume;
    const right = this.audioState?.speakerRightVolume;
    return Number.isFinite(left) && Number.isFinite(right) &&
      left >= 0 && right >= 0 && left <= 60 && right <= 60 && left === right;
  },

  logSpeakerMissionDebug(state) {
    const key = JSON.stringify(state);
    if (key === this.lastSpeakerMissionDebugKey) return;
    this.lastSpeakerMissionDebugKey = key;
    console.info('[Speaker Mission Debug]', {
      speakerLeftVolume: state.leftVolume ?? null,
      speakerRightVolume: state.rightVolume ?? null,
      volumesEqual: state.volumesEqual,
      volumesWithinLimit: state.volumesWithinLimit,
      speakerLeftFacingSofa: state.leftFacing,
      speakerRightFacingSofa: state.rightFacing,
      missionComplete: state.missionComplete
    });
  },

  getMissionContent() {
    return [
      {
        title: 'Nyalakan Pencahayaan Utama',
        description: 'Ruangan terlihat cukup redup sehingga proses evaluasi belum dapat dilakukan dengan optimal. Cari saklar lampu dan nyalakan pencahayaan utama.'
      },
      {
        title: 'Sesuaikan Pencahayaan Ruangan',
        description: 'Lampu sudah menyala, namun tingkat pencahayaan belum tentu nyaman. Periksa lampu plafon dan sesuaikan brightness hingga Lighting Score minimal 75. Lampu mulai dari tingkat yang belum ideal.'
      },
      {
        title: 'Kurangi Kebisingan AC',
        description: 'AC masih berada pada Mode Turbo dan suhu 16°C sehingga ruangan terasa dingin. Periksa AC, pilih Silent Mode, lalu atur suhu ke 22°C–25°C agar ruangan nyaman dan tenang.'
      },
      {
        title: 'Kalibrasi Sistem Audio',
        description: 'Volume speaker kiri dan kanan berbeda, dan keduanya belum menghadap area menonton. Samakan volumenya dan putar kedua speaker agar mengarah ke area sofa.'
      },
      {
        title: 'Kurangi Gangguan Kebisingan',
        description: 'Nyalakan TV untuk menggunakan tampilan hiburan, matikan telepon agar tidak mengganggu, lalu sesuaikan speaker dan perangkat lain hingga Noise Control Score minimal 75. TV hanya menampilkan visual dan tidak menambah kebisingan.'
      },
      {
        title: 'Tempatkan Coffee Table',
        description: 'Coffee table belum berada di tengah karpet. Geser meja agar seimbang di atas karpet, lalu lepaskan furnitur setelah selesai.'
      },
      {
        title: 'Atur Posisi Sofa untuk Menonton',
        description: 'Atur sofa agar menghadap TV dan berada pada jarak menonton yang nyaman. Pastikan meja depan TV berada di antara sofa dan TV dengan jarak yang aman.'
      }
    ][this.missionIndex];
  },

  renderMission(objectives, complete) {
    if (!this.missionText || !this.missionTitle || !this.missionDescription ||
        !this.missionCount || !this.missionStatus || !this.missionObjectives) return;
    const mission = this.getMissionContent();
    const renderKey = JSON.stringify({
      index: this.missionIndex,
      complete,
      objectives: objectives.map(objective => objective.done)
    });
    if (renderKey === this.missionRenderKey) return;
    this.missionRenderKey = renderKey;
    this.missionCount.textContent = `Misi ${this.missionIndex + 1} dari ${MISSION_COUNT}`;
    this.missionTitle.textContent = mission.title;
    this.missionDescription.textContent = mission.description;
    this.missionStatus.textContent = complete ? 'Selesai' : 'Belum Selesai';
    this.missionStatus.dataset.complete = String(complete);
    this.missionObjectives.replaceChildren();
    for (const objective of objectives) {
      const item = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = objective.label;
      const status = document.createElement('span');
      status.className = 'mission-objective__status';
      status.textContent = objective.done ? 'Selesai' : 'Belum';
      item.dataset.complete = String(objective.done);
      item.append(text, status);
      this.missionObjectives.appendChild(item);
    }
    this.scheduleMissionFit();
  },

  scheduleMissionFit() {
    if (this.missionFitFrame) cancelAnimationFrame(this.missionFitFrame);
    this.missionFitFrame = requestAnimationFrame(() => {
      this.missionFitFrame = 0;
      this.fitMissionText();
    });
  },

  fitMissionText() {
    if (!this.missionText) return;
    if (this.missionText.hidden || document.body.dataset.mode !== 'mobile') {
      this.missionText.style.removeProperty('--mission-fit-scale');
      return;
    }

    this.missionText.style.setProperty('--mission-fit-scale', '1');
    const maxWidth = Math.max(0, window.innerWidth / 3 - 2);
    const maxHeight = Math.max(0, (window.visualViewport?.height || window.innerHeight) / 3 - 2);
    const scale = Math.min(
      1,
      maxWidth / this.missionText.scrollWidth,
      maxHeight / this.missionText.scrollHeight
    );
    this.missionText.style.setProperty('--mission-fit-scale', String(scale));
  },

  setMissionCollapsed(collapsed) {
    if (!this.missionText || !this.missionToggle || this.missionCollapsed === collapsed) return;
    this.missionCollapsed = collapsed;
    this.missionText.classList.remove('is-opening');
    this.missionText.hidden = collapsed;
    this.missionText.setAttribute('aria-hidden', String(collapsed));
    this.missionToggle.hidden = !collapsed;
    this.missionToggle.setAttribute('aria-expanded', String(!collapsed));
    this.missionMinimize?.setAttribute('aria-expanded', String(!collapsed));

    if (collapsed) {
      this.missionToggle.focus();
      return;
    }

    requestAnimationFrame(() => {
      if (!this.missionCollapsed) {
        this.missionText.classList.add('is-opening');
        this.scheduleMissionFit();
      }
    });
    this.missionMinimize?.focus();
  },

  updateMissionProgress(time) {
    if (this.gameCompleted) return;

    if (this.missionComplete) {
      if (this.missionAdvanceAt && time >= this.missionAdvanceAt) {
        this.missionIndex++;
        this.missionComplete = false;
        this.missionAdvanceAt = 0;
        this.missionRenderKey = '';
      } else {
        this.renderMission(this.getMissionObjectives(), true);
        return;
      }
    }

    const objectives = this.getMissionObjectives();
    if (objectives.every(objective => objective.done)) {
      this.missionComplete = true;
      if (this.missionIndex === MISSION_COUNT - 1) {
        this.completeGame();
      } else {
        this.missionAdvanceAt = time + 1600;
      }
    }
    this.renderMission(objectives, this.missionComplete);
  },

  updateCinemaExperience() {
    if (!this.gameCompleted) return;
    if (this.cinemaPhase === 'cinematic') {
      this.updateCinemaAnimation();
      return;
    }
    if (this.cinemaPhase !== 'positioning') return;

    const positionStatus = this.getCinemaPositionStatus();
    if (!positionStatus) {
      this.hint.textContent = 'Misi selesai. Masuk ke sela antara sofa dan meja depan TV.';
      return;
    }
    if (!positionStatus.inGap) {
      this.hint.textContent = 'Masuk ke tengah sela antara sofa dan meja depan TV.';
      return;
    }
    if (!positionStatus.facingTV) {
      this.hint.textContent = 'Anda sudah berada di sela. Hadap ke TV untuk melanjutkan.';
      return;
    }

    this.cinemaPhase = 'prompt';
    this.hint.textContent = '';
    this.openEnjoyFilmPopup();
  },

  getCinemaPositionStatus() {
    const editor = this.el.components['furniture-editor'];
    const loader = this.el.components['auto-furniture-loader'];
    const sofa = editor?.items.find(item => item.role === 'sofa');
    const table = editor?.items.find(item => item.id === 'MEJA');
    const tv = this.getRuntimeModelItems(loader).find(item => item.role === 'tv') ||
      editor?.items.find(item => item.role === 'tv');
    const cameraEntity = document.getElementById('player-camera');
    const camera = cameraEntity?.getObject3D('camera');
    if (!sofa?.collider || !table?.collider || !tv?.collider || !camera) return null;

    const center = collider => new THREE.Vector3(
      (collider.minX + collider.maxX) / 2,
      0,
      (collider.minZ + collider.maxZ) / 2
    );
    const sofaCenter = center(sofa.collider);
    const tableCenter = center(table.collider);
    const tvCenter = center(tv.collider);
    const directionToTV = tvCenter.clone().sub(sofaCenter).normalize();
    const sofaHalfExtent = Math.abs(directionToTV.x) *
      (sofa.collider.maxX - sofa.collider.minX) / 2 +
      Math.abs(directionToTV.z) * (sofa.collider.maxZ - sofa.collider.minZ) / 2;
    const tableHalfExtent = Math.abs(directionToTV.x) *
      (table.collider.maxX - table.collider.minX) / 2 +
      Math.abs(directionToTV.z) * (table.collider.maxZ - table.collider.minZ) / 2;
    const tableForwardDistance = tableCenter.sub(sofaCenter).dot(directionToTV);
    const gapLength = tableForwardDistance - sofaHalfExtent - tableHalfExtent;
    const gapCenter = sofaCenter.addScaledVector(
      directionToTV,
      sofaHalfExtent + gapLength / 2
    );
    const playerPosition = cameraEntity.object3D.getWorldPosition(new THREE.Vector3());
    const playerOffset = playerPosition.sub(gapCenter);
    playerOffset.y = 0;
    const playerRadius = this.el.querySelector('#player-rig')
      ?.components['room-collision']?.data?.radius ?? 0.18;
    const usableGapHalfLength = gapLength / 2 - playerRadius - 0.035;
    const playerForwardOffset = Math.abs(playerOffset.dot(directionToTV));
    const playerLateralOffset = Math.abs(
      playerOffset.x * directionToTV.z - playerOffset.z * directionToTV.x
    );
    const cameraDirection = camera.getWorldDirection(new THREE.Vector3());
    cameraDirection.y = 0;
    cameraDirection.normalize();
    const directionFromPlayerToTV = tvCenter.clone().sub(playerPosition);
    directionFromPlayerToTV.y = 0;
    directionFromPlayerToTV.normalize();

    return {
      inGap: gapLength >= playerRadius * 2 + 0.07 &&
        usableGapHalfLength >= 0 &&
        playerForwardOffset <= usableGapHalfLength + 0.02 &&
        playerLateralOffset <= 0.3,
      facingTV: cameraDirection.dot(directionFromPlayerToTV) >= Math.cos(THREE.MathUtils.degToRad(20)),
      directionToTV,
      tv
    };
  },

  openEnjoyFilmPopup() {
    if (!this.enjoyFilmPopup || !this.enjoyFilmButton) {
      console.error('[gameplay] The enjoy-film confirmation UI is missing.');
      return;
    }
    document.getElementById('player-rig')
      ?.components['fps-controls']?.desktopController?.exitPointerLock();
    this.enjoyFilmPopup.hidden = false;
    this.enjoyFilmButton.focus();
  },

  beginCinemaSequence() {
    if (this.cinemaPhase !== 'prompt') return;
    const positionStatus = this.getCinemaPositionStatus();
    const playerRig = document.getElementById('player-rig');
    const cameraEntity = document.getElementById('player-camera');
    const lookControls = cameraEntity?.components['look-controls'];
    if (!positionStatus || !playerRig?.object3D || !cameraEntity?.object3D ||
        !lookControls?.yawObject || !lookControls?.pitchObject) {
      console.error('[gameplay] Could not start the cinema sequence because the player camera is unavailable.');
      return;
    }

    this.cinemaPhase = 'cinematic';
    this.enjoyFilmPopup.hidden = true;
    document.body.classList.add('is-cinema-mode');
    window.dispatchEvent(new Event('blur'));
    document.getElementById('player-rig')
      ?.components['fps-controls']?.pause();
    this.cinemaStartedAt = performance.now();
    this.cinemaFadeStarted = false;
    this.cinemaReloadScheduled = false;
    this.cinemaSequenceStarted = false;
    if (this.cinemaSequenceTimeout) window.clearTimeout(this.cinemaSequenceTimeout);
    this.cinemaSequenceTimeout = 0;
    this.cinemaSequenceStartedAt = 0;
    this.cinemaSequenceTimers.forEach(timer => window.clearTimeout(timer));
    this.cinemaSequenceTimers = [];
    if (this.cinemaEnding) {
      this.cinemaEnding.hidden = true;
      this.cinemaEnding.classList.remove('is-fading-out');
      this.cinemaEnding.setAttribute('aria-hidden', 'true');
    }
    this.cinemaEndTitle?.classList.remove('is-visible');
    this.cinemaEndTitle?.setAttribute('aria-hidden', 'true');
    this.cinemaOpening?.setAttribute('aria-hidden', 'true');
    this.cinemaFinal?.setAttribute('aria-hidden', 'true');
    this.cinemaCreditsRoll?.classList.remove('is-visible');
    this.cinemaCreditsRoll?.setAttribute('aria-hidden', 'true');
    this.cinemaCreditsCrawl?.classList.remove('is-rolling');
    this.cinemaOpeningCards.forEach(card => this.setCinemaStageVisible(card, false));
    this.cinemaFinalCards.forEach(card => this.setCinemaStageVisible(card, false));
    this.cinemaRigStart = playerRig.object3D.position.clone();
    this.cinemaRigEnd = this.cinemaRigStart.clone().addScaledVector(positionStatus.directionToTV, -0.06);
    this.cinemaCameraStart = cameraEntity.object3D.position.clone();
    this.cinemaCameraEnd = this.cinemaCameraStart.clone();
    this.cinemaCameraEnd.y = Math.max(0.9, this.cinemaCameraStart.y - 0.55);
    this.cinemaLookTarget = positionStatus.tv.tvScreenMesh
      ? new THREE.Box3().setFromObject(positionStatus.tv.tvScreenMesh).getCenter(new THREE.Vector3())
      : new THREE.Vector3(
        (positionStatus.tv.collider.minX + positionStatus.tv.collider.maxX) / 2,
        positionStatus.tv.collider.minY +
          (positionStatus.tv.collider.maxY - positionStatus.tv.collider.minY) * 0.7,
        (positionStatus.tv.collider.minZ + positionStatus.tv.collider.maxZ) / 2
      );

    playerRig.object3D.updateWorldMatrix(true, false);
    const rigWorldPosition = playerRig.object3D.getWorldPosition(new THREE.Vector3());
    const rigParent = playerRig.object3D.parent;
    const rigEndWorldPosition = rigParent
      ? rigParent.localToWorld(this.cinemaRigEnd.clone())
      : this.cinemaRigEnd.clone();
    const cameraEndWorldPosition = cameraEntity.object3D.getWorldPosition(new THREE.Vector3())
      .add(rigEndWorldPosition.sub(rigWorldPosition))
      .add(
        this.cinemaCameraEnd.clone()
          .sub(this.cinemaCameraStart)
          .multiply(playerRig.object3D.getWorldScale(new THREE.Vector3()))
          .applyQuaternion(playerRig.object3D.getWorldQuaternion(new THREE.Quaternion()))
      );
    const directionToScreen = this.cinemaLookTarget.clone().sub(cameraEndWorldPosition).normalize()
      .applyQuaternion(playerRig.object3D.getWorldQuaternion(new THREE.Quaternion()).invert());
    this.cinemaLookStartYaw = lookControls.yawObject.rotation.y;
    this.cinemaLookStartPitch = lookControls.pitchObject.rotation.x;
    this.cinemaLookEndYaw = Math.atan2(-directionToScreen.x, -directionToScreen.z) -
      lookControls.magicWindowDeltaEuler.y;
    this.cinemaLookEndPitch = Math.atan2(
      directionToScreen.y,
      Math.hypot(directionToScreen.x, directionToScreen.z)
    ) - lookControls.magicWindowDeltaEuler.x;
    lookControls.pause();
  },

  updateCinemaAnimation() {
    const elapsed = performance.now() - this.cinemaStartedAt;
    const progress = Math.min(1, elapsed / 2500);
    const eased = progress * progress * (3 - 2 * progress);
    const playerRig = document.getElementById('player-rig');
    const cameraEntity = document.getElementById('player-camera');
    if (playerRig?.object3D && cameraEntity?.object3D) {
      playerRig.object3D.position.lerpVectors(this.cinemaRigStart, this.cinemaRigEnd, eased);
      cameraEntity.object3D.position.lerpVectors(this.cinemaCameraStart, this.cinemaCameraEnd, eased);
      const lookControls = cameraEntity.components['look-controls'];
      if (lookControls?.yawObject && lookControls?.pitchObject) {
        const yawDelta = Math.atan2(
          Math.sin(this.cinemaLookEndYaw - this.cinemaLookStartYaw),
          Math.cos(this.cinemaLookEndYaw - this.cinemaLookStartYaw)
        );
        lookControls.yawObject.rotation.y = this.cinemaLookStartYaw + yawDelta * eased;
        lookControls.pitchObject.rotation.x = this.cinemaLookStartPitch +
          (this.cinemaLookEndPitch - this.cinemaLookStartPitch) * eased;
        lookControls.updateOrientation();
      }
    }

    if (elapsed >= 5500 && !this.cinemaFadeStarted) {
      this.cinemaFadeStarted = true;
      document.body.classList.add('is-cinema-fading');
    }
  },

  scheduleCinemaSequenceStepAt(offsetMs, callback) {
    const timer = window.setTimeout(() => {
      this.cinemaSequenceTimers = this.cinemaSequenceTimers.filter(activeTimer => activeTimer !== timer);
      if (!this.cinemaSequenceStarted || this.cinemaPhase !== 'cinematic') return;
      callback();
    }, Math.max(0, this.cinemaSequenceStartedAt + offsetMs - performance.now()));
    this.cinemaSequenceTimers.push(timer);
  },

  setCinemaStageVisible(stage, visible) {
    if (!stage) return;
    stage.classList.toggle('is-visible', visible);
    stage.setAttribute('aria-hidden', String(!visible));
  },

  startCinemaEndingSequence() {
    if (this.cinemaPhase !== 'cinematic' || this.cinemaSequenceStarted) return;
    if (!this.cinemaEnding || !this.cinemaEndTitle || this.cinemaOpeningCards.length !== 3 ||
        !this.cinemaCreditsRoll || !this.cinemaCreditsCrawl || this.cinemaFinalCards.length !== 2) {
      console.error('[gameplay] The cinema ending credits UI is incomplete.');
      this.cinemaReloadScheduled = true;
      window.location.reload();
      return;
    }

    this.cinemaSequenceStarted = true;
    this.cinemaSequenceStartedAt = performance.now();
    this.cinemaEnding.hidden = false;
    this.cinemaEnding.classList.remove('is-fading-out');
    this.cinemaEnding.setAttribute('aria-hidden', 'false');
    this.cinemaEnding.offsetWidth;
    this.setCinemaStageVisible(this.cinemaEndTitle, true);

    const {
      theEnd,
      opening,
      rolling,
      postRollingDelayMs,
      final,
      finalBlack,
      totalDurationMs
    } = CINEMA_ENDING_TIMELINE;
    const finalStartMs = rolling.startMs + rolling.durationMs + postRollingDelayMs;
    const finalCardsDurationMs = final.cardDurationsMs.reduce((sum, durationMs) => sum + durationMs, 0);
    const finalBlackStartMs = finalStartMs + finalCardsDurationMs;
    this.scheduleCinemaSequenceStepAt(
      theEnd.startMs + theEnd.fadeMs + theEnd.holdMs,
      () => this.setCinemaStageVisible(this.cinemaEndTitle, false)
    );

    let openingCardStartMs = opening.startMs;
    opening.cardDurationsMs.forEach((durationMs, index) => {
      const cardIndex = index;
      this.scheduleCinemaSequenceStepAt(
        openingCardStartMs,
        () => this.showCinemaOpeningCard(cardIndex)
      );
      this.scheduleCinemaSequenceStepAt(
        openingCardStartMs + durationMs - opening.fadeMs,
        () => this.setCinemaStageVisible(this.cinemaOpeningCards[cardIndex], false)
      );
      openingCardStartMs += durationMs;
    });

    this.scheduleCinemaSequenceStepAt(rolling.startMs, () => {
      this.cinemaOpening.setAttribute('aria-hidden', 'true');
      this.cinemaCreditsRoll.setAttribute('aria-hidden', 'false');
      this.cinemaCreditsRoll.classList.add('is-visible');
      this.cinemaCreditsCrawl.classList.add('is-rolling');
    });

    this.scheduleCinemaSequenceStepAt(finalStartMs, () => {
      this.cinemaCreditsRoll.classList.remove('is-visible');
      this.cinemaCreditsRoll.setAttribute('aria-hidden', 'true');
      this.cinemaFinal?.setAttribute('aria-hidden', 'false');
      this.showCinemaFinalCard(0);
    });

    let finalCardStartMs = finalStartMs;
    final.cardDurationsMs.forEach((durationMs, index) => {
      const cardIndex = index;
      this.scheduleCinemaSequenceStepAt(
        index === final.cardDurationsMs.length - 1
          ? finalBlackStartMs
          : finalCardStartMs + durationMs - final.fadeMs,
        () => this.setCinemaStageVisible(this.cinemaFinalCards[cardIndex], false)
      );
      if (index > 0) {
        this.scheduleCinemaSequenceStepAt(
          finalCardStartMs,
          () => this.showCinemaFinalCard(cardIndex)
        );
      }
      finalCardStartMs += durationMs;
    });

    this.scheduleCinemaSequenceStepAt(finalBlackStartMs, () => {
      this.cinemaFinal?.setAttribute('aria-hidden', 'true');
      this.cinemaEnding.classList.add('is-fading-out');
    });
    this.scheduleCinemaSequenceStepAt(totalDurationMs, () => {
      if (this.cinemaReloadScheduled) return;
      this.cinemaReloadScheduled = true;
      window.location.reload();
    });
  },

  showCinemaOpeningCard(index) {
    this.cinemaOpening.setAttribute('aria-hidden', 'false');
    this.cinemaOpeningCards.forEach((card, cardIndex) => {
      this.setCinemaStageVisible(card, cardIndex === index);
    });
  },

  showCinemaFinalCard(index) {
    this.cinemaFinal?.setAttribute('aria-hidden', 'false');
    this.cinemaFinalCards.forEach((card, cardIndex) => {
      this.setCinemaStageVisible(card, cardIndex === index);
    });
  },

  makeButton(label, action, active = false, toggle = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.action = action;
    button.textContent = label;
    if (active) button.classList.add('is-active');
    if (toggle) button.setAttribute('aria-pressed', String(active));
    return button;
  },

  addVolumeControl(label, key, value) {
    const row = document.createElement('label');
    row.className = 'interaction-control';
    const title = document.createElement('span');
    title.textContent = label;
    const range = document.createElement('input');
    range.type = 'range';
    range.min = '0';
    range.max = '100';
    range.value = String(value);
    range.dataset.volumeKey = key;
    const output = document.createElement('output');
    output.value = `${value}%`;
    row.append(title, range, output);
    this.controls.appendChild(row);
  },

  renderPanel() {
    if (!this.panel || !this.controls || !this.activeTarget) return;
    this.controls.replaceChildren();
    const {kind, item} = this.activeTarget;
    this.title.textContent = this.activeTarget.label;
    if (kind === 'lamp') {
      const title = document.createElement('p');
      title.className = 'interaction-control__label';
      title.textContent = `Brightness · ${this.brightness}%`;
      this.controls.appendChild(title);
      for (const value of [25, 50, 75, 100]) {
        const label = {25: 'Kurang', 50: 'Baik', 75: 'Ideal', 100: 'Terlalu Terang'}[value];
        const button = this.makeButton(`${value}% · ${label}`, 'brightness', value === this.brightness, true);
        button.value = String(value);
        this.controls.appendChild(button);
      }
    } else if (kind === 'speaker') {
      const isLeft = this.getSpeakerSide(item) === 'left';
      const key = isLeft ? 'speakerLeftVolume' : 'speakerRightVolume';
      this.controls.appendChild(this.makeButton(
        `Power: ${this.audioState[isLeft ? 'speakerLeftOn' : 'speakerRightOn'] ? 'ON' : 'OFF'}`,
        'speaker-power',
        this.audioState[isLeft ? 'speakerLeftOn' : 'speakerRightOn'],
        true
      ));
      this.addVolumeControl(`Volume ${isLeft ? 'Speaker Kiri' : 'Speaker Kanan'}`, key, this.audioState[key]);
      this.controls.append(
        this.makeButton('Rotate Left · 15°', 'speaker-rotate-left'),
        this.makeButton('Rotate Right · 15°', 'speaker-rotate-right')
      );
    } else if (kind === 'ac') {
      if (this.audioState.acError) {
        const warning = document.createElement('p');
        warning.className = 'interaction-panel__warning';
        warning.textContent = 'ERROR TERDETEKSI · Mode awal Turbo';
        this.controls.appendChild(warning);
      }
      this.controls.append(
        this.makeButton(this.audioState.acOn ? 'AC: ON' : 'AC: OFF', 'ac-power', this.audioState.acOn, true),
        this.makeButton('Turbo Mode', 'ac-turbo', this.audioState.acMode === 'turbo', true),
        this.makeButton('Silent Mode', 'ac-silent', this.audioState.acMode === 'silent', true)
      );
      const temperatureRow = document.createElement('label');
      temperatureRow.className = 'interaction-control';
      const temperatureLabel = document.createElement('span');
      temperatureLabel.textContent = 'Suhu AC';
      const temperatureInput = document.createElement('input');
      temperatureInput.type = 'range';
      temperatureInput.min = '16';
      temperatureInput.max = '30';
      temperatureInput.step = '1';
      temperatureInput.value = String(this.getACTemperature());
      temperatureInput.dataset.temperatureKey = 'acTemperature';
      temperatureInput.setAttribute('aria-label', 'Suhu AC');
      const temperatureOutput = document.createElement('output');
      temperatureOutput.value = `${this.getACTemperature()}°C`;
      temperatureRow.append(temperatureLabel, temperatureInput, temperatureOutput);
      const temperatureStatus = document.createElement('p');
      temperatureStatus.className = 'interaction-control__label';
      temperatureStatus.dataset.acTemperatureStatus = '';
      const playerStatus = document.createElement('p');
      playerStatus.className = 'interaction-control__label';
      playerStatus.dataset.playerComfortStatus = '';
      this.controls.append(temperatureRow, temperatureStatus, playerStatus);
      this.updateACTemperatureStatus();
    }
  },

  remove() {
    this.cinemaBlackout?.removeEventListener('transitionend', this.onCinemaBlackoutTransitionEnd);
    if (this.cinemaSequenceTimeout) window.clearTimeout(this.cinemaSequenceTimeout);
    this.cinemaSequenceTimeout = 0;
    this.cinemaSequenceTimers.forEach(timer => window.clearTimeout(timer));
    this.cinemaSequenceTimers = [];
    window.removeEventListener('resize', this.onMissionResize);
    window.visualViewport?.removeEventListener('resize', this.onMissionResize);
    if (this.missionFitFrame) cancelAnimationFrame(this.missionFitFrame);
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('click', this.onCanvasClick, true);
    this.panel?.removeEventListener('click', this.onPanelClick);
    this.panel?.removeEventListener('input', this.onPanelInput);
    this.doorPopup?.removeEventListener('click', this.onDoorPopupClick);
    this.enjoyFilmButton?.removeEventListener('click', this.onEnjoyFilmClick);
    this.completionAudio?.removeEventListener('ended', this.onCompletionAudioEnded);
    if (this.completionPopupFallbackTimeout) {
      window.clearTimeout(this.completionPopupFallbackTimeout);
    }
    document.body.classList.remove('is-game-completed');
    document.removeEventListener('pointerdown', this.onTVUserGesture, true);
    document.removeEventListener('keydown', this.onTVUserGesture, true);
    document.removeEventListener('visibilitychange', this.onTVVisibilityChange);
    this.tvVideo?.removeEventListener('waiting', this.onTVVideoWaiting);
    this.tvVideo?.removeEventListener('playing', this.onTVVideoPlaying);
    this.tvVideo?.removeEventListener('seeking', this.onTVVideoSeeking);
    this.tvVideo?.removeEventListener('seeked', this.onTVVideoSeeked);
    this.tvVideo?.removeEventListener('canplay', this.onTVMediaReady);
    this.tvAudio?.removeEventListener('loadedmetadata', this.onTVMediaReady);
    this.tvAudio?.removeEventListener('canplay', this.onTVMediaReady);
    this.tvVideo?.pause();
    this.tvAudio?.pause();
    if (this.appliedTV?.tvScreenMesh) {
      this.appliedTV.tvScreenMesh.material = this.appliedTV.tvOriginalScreenMaterial;
      if (this.appliedTV.tvOriginalScreenGeometry && this.appliedTV.tvVideoScreenGeometry) {
        this.appliedTV.tvScreenMesh.geometry = this.appliedTV.tvOriginalScreenGeometry;
        this.appliedTV.tvVideoScreenGeometry.dispose();
      }
    }
    this.tvAudioSource?.disconnect();
    this.acGain?.disconnect();
    this.phoneGain?.disconnect();
    this.acPanner?.disconnect();
    this.phonePanner?.disconnect();
    this.acAudioSource?.disconnect();
    this.phoneAudioSource?.disconnect();
    for (const nodes of Object.values(this.tvSpeakerAudio || {})) {
      nodes.gain.disconnect();
      nodes.panner.disconnect();
    }
    this.tvVideoTexture?.dispose();
    this.tvScreenMaterial?.dispose();
    if (this.tvVideo) {
      this.tvVideo.removeAttribute('src');
      this.tvVideo.load();
    }
    if (this.tvAudio) {
      this.tvAudio.removeAttribute('src');
      this.tvAudio.load();
    }
    document.body.classList.remove('is-interaction-panel-open');
  }
});
