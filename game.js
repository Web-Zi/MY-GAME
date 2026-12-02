(() => {
  "use strict";

  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];

  const modal = $("#gameModal");
  const gameScreen = $("#gameScreen");
  const toast = $("#siteToast");

  let selectedMode = "solo";
  let selectedWeapon = "pulse";
  let game = null;
  let raf = 0;
  let toastTimer;

  function ping(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function roomCode() {
    return Math.random().toString(36).slice(2, 6).toUpperCase();
  }

  function openModal(mode = selectedMode) {
    selectedMode = mode;
    $("#customOptions").classList.toggle("hidden", mode !== "custom");
    $("#partyOptions").classList.toggle("hidden", mode !== "party");

    $("#modeNote").textContent =
      mode === "party"
        ? "Create a room link to share. This build is local practice; live shared matches need an online game service."
        : mode === "custom"
          ? "Set up a custom practice match against bots. Move with WASD, aim with your mouse, and click to fire."
          : "Move with WASD, aim with your mouse, and click to fire. Grab the glowing drops.";

    if (mode === "party") {
      $("#partyCode").textContent = roomCode();
    }

    modal.classList.remove("hidden");
  }

  $$(".mode-card").forEach(card => {
    card.addEventListener("click", () => {
      $$(".mode-card").forEach(item => item.classList.remove("selected"));
      card.classList.add("selected");
      selectedMode = card.dataset.mode;
      openModal(selectedMode);
    });
  });

  $("#playBtn").onclick = () => openModal("solo");

  $("#howBtn").onclick = () =>
    ping("WASD move · SHIFT dash · SPACE slide · Mouse aim and fire · 1–4 switch weapons");

  $("#weaponsBtn").onclick = () =>
    document.querySelector(".loadout-section").scrollIntoView({ behavior: "smooth" });

  $("#settingsBtn").onclick = () => ping("Settings are coming soon.");

  $$("[data-close]").forEach(button => {
    button.onclick = () => modal.classList.add("hidden");
  });

  $("#botCount").oninput = event => {
    $("#botValue").textContent = event.target.value;
  };

  $("#copyCode").onclick = async () => {
    const url = new URL(location.href);
    url.searchParams.set("room", $("#partyCode").textContent.replaceAll(" ", ""));

    try {
      await navigator.clipboard.writeText(url.href);
      ping("Room link copied. It opens the game, but does not connect live players yet.");
    } catch {
      ping(url.href);
    }
  };

  $$(".weapon-row").forEach(row => {
    row.onclick = () => {
      $$(".weapon-row").forEach(item => item.classList.remove("active"));
      row.classList.add("active");
      selectedWeapon = row.dataset.weapon;
    };
  });

  const WEAPONS = {
    pulse: {
      name: "PULSE RIFLE",
      cd: 155,
      speed: 690,
      count: 1,
      spread: 0.03,
      damage: 25,
      color: "#d4f15b"
    },
    scatter: {
      name: "SCATTERGUN",
      cd: 520,
      speed: 570,
      count: 7,
      spread: 0.53,
      damage: 12,
      color: "#ff9869"
    },
    longshot: {
      name: "LONGSHOT",
      cd: 700,
      speed: 1050,
      count: 1,
      spread: 0.006,
      damage: 58,
      color: "#8be8d8"
    },
    arc: {
      name: "ARC CASTER",
      cd: 430,
      speed: 510,
      count: 1,
      spread: 0.1,
      damage: 36,
      color: "#91c5ff"
    }
  };

  let renderer;
  let scene;
  let camera;
  let clock;
  let worldGroup;
  let playerRig;
  let weaponGroup;
  let keys = new Set();
  let mouse = { down: false, locked: false };
  let raycaster;
  let botMeshes = [];
  let bulletMeshes = [];
  let dust = [];

  const canvas = $("#gameCanvas");

  function startGame() {
    if (!window.THREE) {
      ping("3D graphics library did not load. Check your connection and refresh.");
      return;
    }

    modal.classList.add("hidden");
    gameScreen.classList.remove("hidden");
    $("#gameOver").classList.add("hidden");

    $("#hudMode").textContent =
      selectedMode === "custom"
        ? "CUSTOM MATCH"
        : selectedMode === "party"
          ? "PARTY PRACTICE"
          : "FREE FOR ALL";

    game = {
      w: innerWidth,
      h: innerHeight,
      player: null,
      bots: [],
      bullets: [],
      particles: [],
      drops: [],
      trees: [],
      rocks: [],
      score: 0,
      time: Number(selectedMode === "custom" ? $("#roundLength").value : 90),
      last: performance.now(),
      over: false
    };

    resize();

    game.player = makePlayer(
      $("#callSign").value.trim() || "ROOKIE",
      0,
      0,
      true,
      $("#weaponSelect").value || selectedWeapon
    );

    const botCount = selectedMode === "custom" ? Number($("#botCount").value) : 3;

    for (let i = 0; i < botCount; i++) {
      const angle = i * Math.PI * 2 / botCount;
      const names = ["MOSS", "VEX", "BYTE", "NOVA", "KITE", "RUNE", "ECHO"];
      const weapons = ["scatter", "longshot", "pulse", "arc"];

      game.bots.push(
        makePlayer(
          names[i],
          Math.cos(angle) * 12,
          Math.sin(angle) * 12,
          false,
          weapons[i % weapons.length]
        )
      );
    }

    makeMap();
    mouse.pitch = 0;
    mouse.down = false;

    if (document.exitPointerLock) {
      document.exitPointerLock();
    }

    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function makePlayer(name, x, y, human, weapon) {
    const botColors = [
      "#ff8869", "#79d8d0", "#b892ff", "#ffd279",
      "#76a9ff", "#ff8ac8", "#a4df7b"
    ];

    return {
      x, y,
      vx: 0,
      vy: 0,
      r: human ? 0.38 : 0.42,
      hp: 100,
      name,
      human,
      weapon,
      angle: 0,
      lastShot: 0,
      score: 0,
      respawn: 0,
      slide: 0,
      flash: 0,
      color: human ? "#d4f15b" : botColors[Math.floor(Math.random() * botColors.length)]
    };
  }

  function resize() {
    if (renderer) {
      renderer.setSize(innerWidth, innerHeight);
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
    }

    if (game) {
      game.w = innerWidth;
      game.h = innerHeight;
    }
  }

  function makeMap() {
    const T = THREE;

    scene = new T.Scene();
    scene.background = new T.Color("#91aaa1");
    scene.fog = new T.Fog("#91aaa1", 28, 75);

    camera = new T.PerspectiveCamera(74, innerWidth / innerHeight, 0.08, 120);

    renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance"
    });

    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.7));
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    clock = new T.Clock();
    worldGroup = new T.Group();
    scene.add(worldGroup);

    scene.add(new T.HemisphereLight(0xd7eee2, 0x253522, 1.7));

    const sun = new T.DirectionalLight(0xffedc7, 3.1);
    sun.position.set(-13, 24, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);

    const floor = new T.Mesh(
      new T.PlaneGeometry(80, 80),
      new T.MeshStandardMaterial({ color: "#425c42", roughness: 1 })
    );

    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.04;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new T.GridHelper(80, 40, "#9bb278", "#77906d");
    grid.position.y = -0.025;
    grid.material.transparent = true;
    grid.material.opacity = 0.2;
    scene.add(grid);

    game.trees = [];
    game.rocks = [];
    game.drops = [];

    function material(color, roughness = 0.78) {
      return new T.MeshStandardMaterial({ color, roughness });
    }

    function addBox(x, z, width, height, depth, color, rotation = 0) {
      const box = new T.Mesh(
        new T.BoxGeometry(width, height, depth),
        material(color)
      );

      box.position.set(x, height / 2, z);
      box.rotation.y = rotation;
      box.castShadow = true;
      box.receiveShadow = true;
      worldGroup.add(box);
      return box;
    }

    for (let i = 0; i < 18; i++) {
      const x = (Math.random() - 0.5) * 36;
      const z = (Math.random() - 0.5) * 36;

      if (Math.hypot(x, z) < 5) continue;

      const rock = new T.Mesh(
        new T.DodecahedronGeometry(0.6 + Math.random() * 0.5, 0),
        material(i % 3 ? "#636d4d" : "#807552")
      );

      rock.position.set(x, 0.55, z);
      rock.scale.y = 0.7;
      rock.castShadow = true;
      rock.receiveShadow = true;
      worldGroup.add(rock);
      game.rocks.push({ x, z, r: 0.8 });
    }

    for (let i = 0; i < 18; i++) {
      const x = (Math.random() - 0.5) * 36;
      const z = (Math.random() - 0.5) * 36;

      if (Math.hypot(x, z) < 5) continue;

      const trunk = new T.Mesh(
        new T.CylinderGeometry(0.16, 0.27, 1.8, 7),
        material("#624e36")
      );

      trunk.position.set(x, 0.9, z);
      trunk.castShadow = true;
      worldGroup.add(trunk);

      for (let j = 0; j < 3; j++) {
        const crown = new T.Mesh(
          new T.IcosahedronGeometry(1.05 - j * 0.1, 1),
          material(["#426544", "#57794d", "#66814d"][j])
        );

        crown.position.set(
          x + (Math.random() - 0.5) * 0.28,
          1.8 + j * 0.48,
          z + (Math.random() - 0.5) * 0.25
        );
        crown.scale.set(1, 0.88, 1);
        crown.castShadow = true;
        crown.receiveShadow = true;
        worldGroup.add(crown);
      }

      game.trees.push({ x, z, r: 1.05 });
    }

    for (let i = 0; i < 7; i++) {
      const x = (Math.random() - 0.5) * 32;
      const z = (Math.random() - 0.5) * 32;

      if (Math.hypot(x, z) < 4) continue;

      addBox(x, z, 2.8, 1.15, 0.55, "#75694b", Math.random() * Math.PI);
      addBox(x, z, 2.45, 0.22, 0.65, "#bd9764", Math.random() * Math.PI);
    }

    for (let i = 0; i < 5; i++) {
      const x = (Math.random() - 0.5) * 31;
      const z = (Math.random() - 0.5) * 31;

      const gem = new T.Mesh(
        new T.OctahedronGeometry(0.3),
        new T.MeshStandardMaterial({
          color: i % 2 ? "#d4f15b" : "#ff9273",
          emissive: i % 2 ? "#587018" : "#76251a",
          emissiveIntensity: 1.3
        })
      );

      gem.position.set(x, 0.75, z);
      worldGroup.add(gem);
      game.drops.push({ x, z, mesh: gem, type: i % 2 ? "heal" : "weapon", spin: 0 });
    }

    const avatar = new T.Group();
    const skin = material("#e9bc8b");
    const gear = material("#d4f15b");
    const dark = material("#26322a");

    const torso = new T.Mesh(new T.BoxGeometry(0.48, 0.58, 0.28), gear);
    torso.position.y = 1.12;
    torso.castShadow = true;
    avatar.add(torso);

    const head = new T.Mesh(new T.SphereGeometry(0.2, 12, 10), skin);
    head.position.y = 1.59;
    avatar.add(head);

    const helmet = new T.Mesh(
      new T.SphereGeometry(0.22, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      dark
    );
    helmet.position.y = 1.69;
    avatar.add(helmet);

    for (const side of [-1, 1]) {
      const leg = new T.Mesh(new T.BoxGeometry(0.17, 0.53, 0.2), dark);
      leg.position.set(side * 0.14, 0.42, 0);
      avatar.add(leg);

      const arm = new T.Mesh(new T.BoxGeometry(0.15, 0.48, 0.17), skin);
      arm.position.set(side * 0.32, 1.14, 0);
      avatar.add(arm);
    }

    playerRig = new T.Group();
    playerRig.add(avatar);
    scene.add(playerRig);

    const gun = new T.Group();
    gun.position.set(0.32, -0.27, -0.55);
    camera.add(gun);

    const body = new T.Mesh(
      new T.BoxGeometry(0.17, 0.16, 0.58),
      material("#35493c")
    );
    body.position.z = -0.15;
    gun.add(body);

    const barrel = new T.Mesh(
      new T.CylinderGeometry(0.04, 0.05, 0.42, 8),
      material("#a9c27a")
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.035, -0.51);
    gun.add(barrel);

    const grip = new T.Mesh(
      new T.BoxGeometry(0.09, 0.2, 0.12),
      material("#202a24")
    );
    grip.position.set(0, -0.15, -0.08);
    gun.add(grip);

    weaponGroup = gun;
    camera.add(gun);
    scene.add(camera);
    raycaster = new T.Raycaster();

    botMeshes = [];

    for (const bot of game.bots) {
      const group = new T.Group();
      const bodyMaterial = material("#e67b5b");

      const chest = new T.Mesh(
        new T.CapsuleGeometry(0.34, 0.68, 4, 8),
        bodyMaterial
      );
      chest.position.y = 1.05;
      chest.castShadow = true;
      group.add(chest);

      const face = new T.Mesh(new T.SphereGeometry(0.24, 12, 9), material("#dbb58f"));
      face.position.y = 1.67;
      group.add(face);

      const cap = new T.Mesh(
        new T.SphereGeometry(0.27, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.53),
        material("#2c352d")
      );
      cap.position.y = 1.76;
      group.add(cap);

      const botGun = new T.Mesh(
        new T.BoxGeometry(0.14, 0.14, 0.62),
        material("#303d34")
      );
      botGun.position.set(0.24, 1.05, -0.22);
      group.add(botGun);

      group.position.set(bot.x, 0, bot.y);
      scene.add(group);
      bot.mesh = group;
      botMeshes.push(group);
    }

    for (let i = 0; i < 80; i++) {
      dust.push(new T.Vector3(
        (Math.random() - 0.5) * 48,
        Math.random() * 4,
        (Math.random() - 0.5) * 48
      ));
    }

    const particles = new T.BufferGeometry().setFromPoints(dust);
    const points = new T.Points(
      particles,
      new T.PointsMaterial({ color: "#d4efad", size: 0.035, transparent: true, opacity: 0.48 })
    );
    scene.add(points);

    const border = material("#273d31");

    for (const [x, z, width, depth] of [
      [0, -21, 43, 0.6],
      [0, 21, 43, 0.6],
      [-21, 0, 0.6, 43],
      [21, 0, 0.6, 43]
    ]) {
      addBox(x, z, width, 0.8, depth, "#344b38");
    }
  }

  function loop(now) {
    if (!game || game.over) return;

    const dt = Math.min(0.04, (now - game.last) / 1000);
    game.last = now;
    update(dt, now);
    draw();
    raf = requestAnimationFrame(loop);
  }

  function obstacle(player) {
    for (const object of [...game.trees, ...game.rocks]) {
      const dx = player.x - object.x;
      const dz = player.y - object.z;
      const distance = Math.hypot(dx, dz);
      const minimum = player.r + object.r * 0.76;

      if (distance < minimum && distance > 0) {
        player.x += dx / distance * (minimum - distance);
        player.y += dz / distance * (minimum - distance);
        player.vx *= 0.65;
        player.vy *= 0.65;
      }
    }
  }

  function update(dt, now) {
    const g = game;
    const player = g.player;

    g.time -= dt;

    if (g.time <= 0) {
      finish();
      return;
    }

    if (player.hp <= 0) {
      player.respawn = (player.respawn || 1) - dt;

      if (player.respawn <= 0) {
        player.hp = 100;
        player.x = 0;
        player.y = 0;
        playerRig.visible = true;
      }
    }

    const forward =
      (keys.has("w") || keys.has("arrowup") ? 1 : 0) -
      (keys.has("s") || keys.has("arrowdown") ? 1 : 0);

    const side =
      (keys.has("d") || keys.has("arrowright") ? 1 : 0) -
      (keys.has("a") || keys.has("arrowleft") ? 1 : 0);

    const pace = keys.has("shift") ? 8.4 : keys.has(" ") ? 7.4 : 5.4;
    const angle = camera.rotation.y;

    let dx = Math.sin(angle) * forward + Math.cos(angle) * side;
    let dz = -Math.cos(angle) * forward + Math.sin(angle) * side;
    const length = Math.hypot(dx, dz) || 1;

    dx /= length;
    dz /= length;

    player.vx = dx * pace;
    player.vy = dz * pace;
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    obstacle(player);

    player.x = Math.max(-19, Math.min(19, player.x));
    player.y = Math.max(-19, Math.min(19, player.y));

    playerRig.position.set(player.x, 0, player.y);
    playerRig.rotation.y = angle;
    playerRig.visible = false;

    camera.position.set(player.x, 1.65, player.y);
    camera.rotation.order = "YXZ";
    camera.rotation.y = angle;
    camera.rotation.x = mouse.pitch || 0;

    if (weaponGroup) {
      weaponGroup.position.x = 0.32 + Math.sin(now * 0.012) * ((forward || side) ? 0.009 : 0);
      weaponGroup.position.y = -0.27 + Math.abs(Math.sin(now * 0.012)) * ((forward || side) ? 0.012 : 0);
    }

    if (mouse.down && player.hp > 0 && mouse.locked) {
      shoot(player, now);
    }

    for (const bot of g.bots) {
      if (bot.hp <= 0) {
        bot.respawn -= dt;

        if (bot.respawn <= 0) {
          bot.hp = 100;
          bot.x = (Math.random() - 0.5) * 30;
          bot.y = (Math.random() - 0.5) * 30;
          bot.mesh.visible = true;
        }

        continue;
      }

      const tx = player.x - bot.x;
      const tz = player.y - bot.y;
      const distance = Math.hypot(tx, tz) || 1;
      const direction = distance > 11 ? 1 : distance < 5 ? -0.4 : 0;

      bot.vx += (tx / distance * 2.7 * direction - bot.vx) * Math.min(1, dt * 2);
      bot.vy += (tz / distance * 2.7 * direction - bot.vy) * Math.min(1, dt * 2);
      bot.x += bot.vx * dt;
      bot.y += bot.vy * dt;

      if (bot.mesh) {
        bot.mesh.position.set(bot.x, 0, bot.y);
        bot.mesh.rotation.y = Math.atan2(tx, tz);
      }

      if (distance < 19 && Math.random() < dt * 0.48) {
        player.hp = Math.max(0, player.hp - (7 + Math.random() * 6));

        if (player.hp <= 0) {
          player.respawn = 2;
          $("#gameToast").textContent = "TAGGED OUT — RESPAWNING";
        }
      }
    }

    for (let i = g.bullets.length - 1; i >= 0; i--) {
      const bullet = g.bullets[i];

      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.life -= dt;

      const target =
        bullet.owner === player
          ? g.bots.find(bot => bot.hp > 0 && Math.hypot(bullet.x - bot.x, bullet.y - bot.y) < bot.r + bullet.r)
          : Math.hypot(bullet.x - player.x, bullet.y - player.y) < player.r + bullet.r
            ? player
            : null;

      if (target) {
        target.hp -= bullet.damage;

        if (target.hp <= 0) {
          target.hp = 0;
          target.respawn = 2.5;
          target.score++;

          if (target === player) {
            player.respawn = 2.3;
            $("#gameToast").textContent = "TAGGED OUT — RESPAWNING";
          } else {
            g.score++;
            if (target.mesh) target.mesh.visible = false;
          }

          if (g.score >= 10) {
            finish();
            return;
          }
        }

        if (bullet.mesh) scene.remove(bullet.mesh);
        g.bullets.splice(i, 1);
        continue;
      }

      if (bullet.mesh) {
        bullet.mesh.position.x = bullet.x;
        bullet.mesh.position.z = bullet.y;
      }

      if (bullet.life <= 0) {
        if (bullet.mesh) scene.remove(bullet.mesh);
        g.bullets.splice(i, 1);
      }
    }

    for (const drop of g.drops) {
      drop.spin += dt;
      drop.mesh.position.y = 0.75 + Math.sin(now * 0.003 + drop.spin) * 0.12;
      drop.mesh.rotation.y += dt;

      if (Math.hypot(player.x - drop.x, player.y - drop.z) < 1.2) {
        if (drop.type === "heal") {
          player.hp = Math.min(100, player.hp + 30);
        } else {
          player.weapon = ["pulse", "scatter", "longshot", "arc"][
            Math.floor(Math.random() * 4)
          ];
          selectedWeapon = player.weapon;
        }

        drop.x = (Math.random() - 0.5) * 30;
        drop.z = (Math.random() - 0.5) * 30;
        drop.mesh.position.set(drop.x, 0.8, drop.z);
      }
    }

    $("#healthBar").style.width = Math.max(0, player.hp) + "%";
    $("#healthText").textContent = Math.max(0, Math.ceil(player.hp));
    $("#hudWeapon").textContent = WEAPONS[player.weapon].name;

    const seconds = Math.ceil(g.time);
    $("#gameClock").textContent =
      String(Math.floor(seconds / 60)).padStart(2, "0") +
      ":" +
      String(seconds % 60).padStart(2, "0");

    $("#scoreBoard").innerHTML = [player, ...g.bots]
      .sort((a, b) => b.score - a.score)
      .map(person =>
        `<div class="score-line ${person.human ? "you" : ""}"><span>${escapeText(person.name)}</span><b>${person.score}</b></div>`
      )
      .join("");
  }

  function shoot(player, now) {
    const spec = WEAPONS[player.weapon];

    if (now - player.lastShot < spec.cd) return;
    player.lastShot = now;

    const T = THREE;
    const origin = camera.getWorldPosition(new T.Vector3());
    const direction = camera.getWorldDirection(new T.Vector3());

    for (let i = 0; i < spec.count; i++) {
      const spread = spec.spread;
      const velocity = direction
        .clone()
        .add(new T.Vector3(
          (Math.random() - 0.5) * spread,
          (Math.random() - 0.5) * spread,
          0
        ))
        .normalize();

      const bulletMesh = new T.Mesh(
        new T.SphereGeometry(0.085, 6, 6),
        new T.MeshBasicMaterial({ color: spec.color })
      );

      bulletMesh.position.copy(origin).add(velocity.clone().multiplyScalar(0.65));
      scene.add(bulletMesh);

      game.bullets.push({
        x: bulletMesh.position.x,
        y: bulletMesh.position.z,
        vx: velocity.x * spec.speed / 150,
        vy: velocity.z * spec.speed / 150,
        life: 1.1,
        damage: spec.damage,
        owner: player,
        mesh: bulletMesh,
        r: 0.35
      });
    }

    weaponGroup.position.z = -0.72;
    setTimeout(() => {
      if (weaponGroup) weaponGroup.position.z = -0.55;
    }, 65);
  }

  function draw() {
    if (renderer && scene && camera) {
      renderer.render(scene, camera);
    }
  }

  function finish() {
    if (!game || game.over) return;

    game.over = true;

    if (document.pointerLockElement) {
      document.exitPointerLock();
    }

    mouse.locked = false;
    $("#resultTitle").textContent = game.score >= 10 ? "YOU OWNED IT" : "TIME UP";
    $("#resultText").textContent =
      `${game.score} eliminations · ${game.bots.reduce((sum, bot) => sum + bot.score, 0)} bot eliminations`;

    $("#gameOver").classList.remove("hidden");
  }

  function escapeText(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function leave() {
    cancelAnimationFrame(raf);

    if (document.pointerLockElement) {
      document.exitPointerLock();
    }

    mouse.locked = false;
    mouse.down = false;

    if (renderer) {
      renderer.dispose();
      renderer = null;
    }

    scene = null;
    camera = null;
    game = null;
    gameScreen.classList.add("hidden");
    modal.classList.add("hidden");
  }

  $("#startGame").onclick = startGame;
  $("#leaveGame").onclick = leave;
  $("#backLobby").onclick = leave;
  $("#rematchBtn").onclick = startGame;

  canvas.addEventListener("mousemove", event => {
    if (mouse.locked) {
      camera.rotation.y -= event.movementX * 0.0022;
      mouse.pitch = Math.max(
        -1.25,
        Math.min(1.15, (mouse.pitch || 0) - event.movementY * 0.0022)
      );
    }
  });

  canvas.addEventListener("click", () => {
    if (game && !mouse.locked) {
      canvas.requestPointerLock();
    }
  });

  document.addEventListener("pointerlockchange", () => {
    mouse.locked = document.pointerLockElement === canvas;
    $("#gameToast").textContent = mouse.locked
      ? "FIRST TO 10 TAKES THE DROP"
      : "CLICK TO LOCK MOUSE · ESC TO UNLOCK";
  });

  canvas.addEventListener("mousedown", () => {
    if (mouse.locked) mouse.down = true;
  });

  window.addEventListener("mouseup", () => {
    mouse.down = false;
  });

  canvas.addEventListener("contextmenu", event => event.preventDefault());

  window.addEventListener("keydown", event => {
    const key = event.key.toLowerCase();

    if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
      event.preventDefault();
    }

    keys.add(key);

    if (game && "1234".includes(key)) {
      const weapons = ["pulse", "scatter", "longshot", "arc"];
      game.player.weapon = weapons[Number(key) - 1];
    }

    if (key === "escape" && game && mouse.locked) {
      document.exitPointerLock();
      mouse.locked = false;
    } else if (key === "escape" && game) {
      leave();
    }
  });

  window.addEventListener("keyup", event => keys.delete(event.key.toLowerCase()));

  window.addEventListener("blur", () => {
    keys.clear();
    mouse.down = false;
  });

  window.addEventListener("resize", resize);

  const room = new URLSearchParams(location.search).get("room");

  if (room) {
    selectedMode = "party";
    $("#partyCode").textContent = room;
    ping(`Room ${room} loaded. Live joining is not connected in this browser-only build.`);
  }
})();
