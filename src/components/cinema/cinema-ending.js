import { CINEMA_ENDING_TIMELINE } from './cinema-timeline.js';

export const CINEMA_ENDING_METHODS = {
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
    const finalStartMs =
      rolling.startMs + rolling.durationMs + postRollingDelayMs;

    const finalCardsDurationMs =
      final.cardDurationsMs.reduce((sum, durationMs) => sum + durationMs, 0);

    const finalBlackStartMs =
      finalStartMs + finalCardsDurationMs;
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

      // Fade-out dimulai sebelum durasi card selesai.
      this.scheduleCinemaSequenceStepAt(
        finalCardStartMs + durationMs - final.fadeMs,
        () => this.setCinemaStageVisible(
          this.cinemaFinalCards[cardIndex],
          false
        )
      );

      // Menampilkan card berikutnya.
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
  }
};
