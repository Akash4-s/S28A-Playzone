import * as THREE from 'three';

export type WeatherKind =
  | 'SUNNY'
  | 'PARTLY_CLOUDY'
  | 'OVERCAST'
  | 'LIGHT_RAIN'
  | 'HEAVY_RAIN'
  | 'THUNDERSTORM'
  | 'FOG'
  | 'DENSE_FOG'
  | 'WINTER_MORNING'
  | 'DUSTY';

export type TimeOfDayMode =
  | 'AUTO'
  | 'EARLY_MORNING'
  | 'MORNING'
  | 'AFTERNOON'
  | 'EVENING'
  | 'NIGHT';

export interface WeatherTargets {
  sky: { material: THREE.ShaderMaterial };
  cloudMat: THREE.ShaderMaterial;
  sunDirection: THREE.Vector3;
  scene: THREE.Scene;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  renderer: THREE.WebGLRenderer;
  wetMaterials: THREE.MeshStandardMaterial[];
  nightGlowMaterials?: THREE.MeshStandardMaterial[];
  rainPoints: THREE.Points | null;
}

/**
 * Dynamic Weather & 24-Hour Day/Night Controller (`WeatherSystem`).
 * Supports 10 Indian weather presets, 5 time-of-day periods, lightning flashes,
 * wet road/rail reflections, fog/dust visibility, and warm night window/lamp lighting.
 */
export class WeatherSystem {
  public weather: WeatherKind;
  public timeOfDay: TimeOfDayMode = 'AUTO';
  public isNight = false;
  public darknessFactor = 0; // 0 = bright day, 1 = night/tunnel
  public visibilityLabel = 'CLEAR SUNNY';
  private lightningTimer = 6;
  private lightningFlash = 0;

  constructor(initialWeather: WeatherKind = 'SUNNY') {
    this.weather = initialWeather;
  }

  public apply(t: WeatherTargets, simTimeSec: number, dt: number, tunnelFactor = 0): void {
    const hourOfDay = this.resolveHour(simTimeSec);
    this.isNight = hourOfDay < 5.6 || hourOfDay >= 19.2;

    let elevDeg = 42;
    let sunHex = 0xfff5e4;
    let sunIntensity = 2.55;
    let hemiSky = 0xdbeafe;
    let hemiGnd = 0x4b4a36;
    let hemiInt = 0.74;
    let skyHex = 0x9ec7ea;
    let fogHex = 0xc7d8e6;
    let fogDensity = 0.0012;
    let cloudCover = 0.34;
    let cloudTint = 0xffffff;
    let exposure = 1.04;
    let periodDark = 0;

    if (hourOfDay < 5.2 || hourOfDay >= 19.4) {
      // Night (7 PM - 4 AM) — moonlit dark blue ambient so buildings & signals stay legible
      elevDeg = -7;
      sunHex = 0x93c5fd;
      sunIntensity = 0.42;
      hemiSky = 0x1e293b;
      hemiGnd = 0x0b101b;
      hemiInt = 0.52;
      skyHex = 0x0b1426;
      fogHex = 0x0e192f;
      fogDensity = 0.0017;
      cloudCover = 0.28;
      cloudTint = 0x334155;
      exposure = 0.92;
      periodDark = 1;
    } else if (hourOfDay < 7.2) {
      // Early Morning / Sunrise (4 AM - 7 AM)
      const f = Math.max(0, Math.min(1, (hourOfDay - 5.2) / 2.0));
      elevDeg = 6 + f * 16;
      sunHex = 0xfdba74;
      sunIntensity = 1.35 + f * 0.75;
      hemiSky = 0xfde68a;
      hemiGnd = 0x3f3a2c;
      hemiInt = 0.65;
      skyHex = 0xcfdff0;
      fogHex = 0xe8d5c4;
      fogDensity = 0.0016;
      cloudTint = 0xfed7aa;
      exposure = 1.0;
      periodDark = 1 - f * 0.75;
    } else if (hourOfDay < 11.2) {
      // Morning (7 AM - 11 AM)
      elevDeg = 28 + ((hourOfDay - 7.2) / 4.0) * 20;
      sunHex = 0xfff5e4;
      sunIntensity = 2.45;
      exposure = 1.04;
    } else if (hourOfDay < 16.3) {
      // Afternoon (11 AM - 4 PM)
      elevDeg = 54;
      sunHex = 0xfffbeb;
      sunIntensity = 2.7;
      exposure = 1.06;
    } else {
      // Evening / Golden Sunset (4 PM - 7 PM)
      const f = Math.max(0, Math.min(1, (hourOfDay - 16.3) / 3.1));
      elevDeg = 24 - f * 20;
      sunHex = f > 0.55 ? 0xfb923c : 0xfdba74;
      sunIntensity = 2.0 - f * 1.1;
      hemiSky = f > 0.55 ? 0xfca5a5 : 0xfde68a;
      fogHex = f > 0.55 ? 0xc29886 : 0xe2c7b3;
      cloudTint = 0xfdba74;
      exposure = 0.98;
      periodDark = Math.max(0, f - 0.35) * 1.2;
    }

    // Apply 10 Weather Presets
    let isWet = false;
    let rainSpeed = 0;
    let dustStrength = 0;
    switch (this.weather) {
      case 'PARTLY_CLOUDY':
        cloudCover = 0.54;
        sunIntensity *= 0.86;
        fogDensity = 0.00135;
        this.visibilityLabel = 'PARTLY CLOUDY';
        break;
      case 'OVERCAST':
        cloudCover = 0.78;
        cloudTint = this.isNight ? 0x334155 : 0xcbd5e1;
        sunIntensity *= 0.62;
        fogHex = this.isNight ? 0x111a2e : 0xb8c4d0;
        skyHex = fogHex;
        fogDensity = 0.00175;
        this.visibilityLabel = 'OVERCAST SKY';
        break;
      case 'LIGHT_RAIN':
        cloudCover = 0.86;
        cloudTint = this.isNight ? 0x1e293b : 0x7c8a99;
        sunIntensity *= 0.52;
        fogHex = this.isNight ? 0x0f172a : 0x8794a3;
        skyHex = fogHex;
        fogDensity = 0.0023;
        isWet = true;
        rainSpeed = 26;
        this.visibilityLabel = 'LIGHT RAIN';
        break;
      case 'HEAVY_RAIN':
        cloudCover = 0.96;
        cloudTint = 0x475569;
        sunIntensity *= 0.32;
        fogHex = this.isNight ? 0x090f1d : 0x64748b;
        skyHex = fogHex;
        fogDensity = 0.0038;
        isWet = true;
        rainSpeed = 42;
        this.visibilityLabel = 'HEAVY RAIN';
        break;
      case 'THUNDERSTORM': {
        cloudCover = 0.99;
        cloudTint = 0x334155;
        sunIntensity *= 0.24;
        fogHex = 0x3f4c5e;
        skyHex = 0x334155;
        fogDensity = 0.0044;
        isWet = true;
        rainSpeed = 48;
        this.lightningTimer -= dt;
        if (this.lightningTimer <= 0) {
          this.lightningFlash = 1.0;
          this.lightningTimer = 4 + Math.random() * 7;
        }
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 5.2);
        if (this.lightningFlash > 0.05) {
          sunIntensity += this.lightningFlash * 3.8;
          sunHex = 0xe0f2fe;
          skyHex = 0x94a3b8;
        }
        this.visibilityLabel = 'THUNDERSTORM';
        break;
      }
      case 'FOG':
        cloudCover = 0.58;
        fogHex = this.isNight ? 0x1e293b : 0xdbe4ee;
        skyHex = fogHex;
        fogDensity = 0.0052;
        sunIntensity *= 0.55;
        this.visibilityLabel = 'MORNING FOG';
        break;
      case 'DENSE_FOG':
        cloudCover = 0.65;
        fogHex = this.isNight ? 0x162032 : 0xe2e8f0;
        skyHex = fogHex;
        fogDensity = 0.0095;
        sunIntensity *= 0.38;
        this.visibilityLabel = 'DENSE FOG (LOW VIS)';
        break;
      case 'WINTER_MORNING':
        cloudCover = 0.42;
        fogHex = this.isNight ? 0x172033 : 0xd3e2f0;
        fogDensity = 0.0036;
        sunHex = 0xfff7ed;
        sunIntensity *= 0.78;
        this.visibilityLabel = 'WINTER MORNING';
        break;
      case 'DUSTY':
        cloudCover = 0.45;
        fogHex = this.isNight ? 0x292018 : 0xd6bfa2;
        skyHex = this.isNight ? 0x1c1610 : 0xdcc4a3;
        cloudTint = 0xe7d2b4;
        fogDensity = 0.0038;
        dustStrength = 1;
        this.visibilityLabel = 'DUSTY HAZE';
        break;
      default:
        this.visibilityLabel = this.isNight
          ? 'CLEAR NIGHT'
          : hourOfDay < 7.2
            ? 'EARLY MORNING'
            : hourOfDay >= 16.3
              ? 'EVENING GLOW'
              : 'CLEAR SUNNY';
    }

    if (tunnelFactor > 0.02) {
      fogHex = new THREE.Color(fogHex).lerp(new THREE.Color(0x05070c), tunnelFactor).getHex();
      fogDensity = THREE.MathUtils.lerp(fogDensity, 0.018, tunnelFactor);
      sunIntensity *= 1 - tunnelFactor * 0.92;
      hemiInt *= 1 - tunnelFactor * 0.85;
      exposure = THREE.MathUtils.lerp(exposure, 0.82, tunnelFactor);
    }

    this.darknessFactor = Math.max(periodDark, tunnelFactor, this.isNight ? 1 : 0);

    const elev = THREE.MathUtils.degToRad(elevDeg);
    const azimuth = THREE.MathUtils.degToRad(145);
    t.sunDirection.set(
      Math.cos(elev) * Math.sin(azimuth),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(azimuth),
    ).normalize();

    const u = t.sky.material.uniforms;
    u.sunPosition.value.copy(t.sunDirection);
    u.turbidity.value = isWet ? 14 : dustStrength > 0 ? 16 : this.weather.includes('FOG') ? 18 : 1.6;
    u.rayleigh.value = this.isNight ? 0.15 : isWet ? 0.6 : 1.45;

    t.cloudMat.uniforms.uCover.value = cloudCover;
    (t.cloudMat.uniforms.uTint.value as THREE.Color).setHex(cloudTint);
    (t.cloudMat.uniforms.uSun.value as THREE.Vector3).copy(t.sunDirection);

    (t.scene.background as THREE.Color).setHex(skyHex);
    if (t.scene.fog instanceof THREE.FogExp2) {
      t.scene.fog.color.setHex(fogHex);
      t.scene.fog.density = fogDensity;
    }

    t.sunLight.color.setHex(sunHex);
    t.sunLight.intensity = sunIntensity;
    t.sunLight.position.copy(t.sunDirection).multiplyScalar(180);
    t.hemiLight.color.setHex(hemiSky);
    t.hemiLight.groundColor.setHex(hemiGnd);
    t.hemiLight.intensity = hemiInt;
    t.scene.environmentIntensity = this.isNight ? 0.25 : isWet ? 0.52 : 0.72;
    t.renderer.toneMappingExposure = exposure;

    for (const m of t.wetMaterials) {
      m.roughness = isWet ? 0.14 : 0.36;
      m.metalness = isWet ? 0.7 : 0.45;
    }
    if (t.nightGlowMaterials) {
      for (const nm of t.nightGlowMaterials) {
        nm.emissiveIntensity = Math.min(1.4, this.darknessFactor * 1.25);
      }
    }

    if (t.rainPoints) {
      t.rainPoints.visible = rainSpeed > 0 && tunnelFactor < 0.5;
      if (t.rainPoints.visible) {
        const attr = t.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < attr.count; i++) {
          let y = attr.getY(i) - dt * rainSpeed;
          if (y < 0) y = 45;
          attr.setY(i, y);
        }
        attr.needsUpdate = true;
      }
    }
  }

  private resolveHour(simTimeSec: number): number {
    if (this.timeOfDay === 'EARLY_MORNING') return 5.8;
    if (this.timeOfDay === 'MORNING') return 9.0;
    if (this.timeOfDay === 'AFTERNOON') return 13.5;
    if (this.timeOfDay === 'EVENING') return 17.9;
    if (this.timeOfDay === 'NIGHT') return 22.0;
    return (simTimeSec / 3600) % 24;
  }
}
