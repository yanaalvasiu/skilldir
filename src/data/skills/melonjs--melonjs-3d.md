---
name: melonjs-3d
description: "Use this skill for anything 3D or 2.5D in melonJS — Camera3d, Mesh, InstancedMesh, Sprite3d billboards, Light3d, ground shadows, glTF/GLB scenes, and depth sorting. Covers the Y-down/+Z-forward convention (OpenGL's inverse), the cameraClass opt-in, orthographic projection, clip planes, tiled or scrolling textures, and the Canvas fallback's limits. Triggers on: Camera3d, toon, cel shading, toonBands, outlineWidth, outlineMode, rimLight, isometric, orthoHeight, orthoWidth, projection, Trail3d, billboard, glTF, glb, 3D, 2.5D, depth, cameraClass, fov, setClipPlanes, setFog, fog, heightFalloff, transparent, transparency, blendMode, overlay, z-fighting, castGroundShadow, shadowGroundPoint, lit, emissive, specular, shininess, normalMap, alphaCutoff, uvScale, uvMapping, triplanar, depthTest, vertexColors, worldToScreen, screenToRay, screenToWorld, pick, pickable, intersectRay, followOffset, setBasis, getBasis, lookAt, orbit, up vector, gimbal, slerp, turn a direction, physics, rapier3d, Capsule3d, TriangleMesh3d."
license: MIT
---

# 3D and 2.5D in melonJS

> melonJS is a 2D engine that grew a real 3D tier: perspective cameras, meshes,
> instancing, glTF scenes and 3D lights. Most of what a model "knows" about 3D
> graphics comes from the OpenGL convention, and **melonJS's is the inverse**.
> Read the conventions section before writing any 3D code.

## Coordinate conventions — the inverse of OpenGL

This is the single most important thing on this page.

| | melonJS | OpenGL convention |
|---|---|---|
| vertical | **Y-down** — higher `y` is *lower* on screen | Y-up |
| depth | **+Z forward** — higher `z` is *farther* away | −Z forward |

`Camera3d` exposes three rotation angles: `camera.pitch`
(X, look up/down), `camera.yaw` (Y, look left/right) and `camera.roll` (Z, bank
the horizon). The view is `R(yaw) ∘ R(pitch) ∘ R(roll)` inverted, and the frustum
planes come off that same matrix — so culling follows a banked view.

The basis those angles produce is **readable and writable**: `getBasis(right,
up, forward)` reads it, `setBasis(right, up, forward)` poses the camera from
one.

`camera.rotate()` is NOT the way to bank a 3D camera. It writes the inherited
`currentTransform`, which a 3D view never reads, so the call is silently inert.
Set `roll`. (On a `Camera2d` it is the other way round: roll IS that transform's
rotation, which is why `worldToLocal` / `localToWorld` compensate for it.)

The payoff is that 2D code translates directly — anywhere you used `pos.x` /
`pos.y`, add `pos.z` and the maths still holds. The cost is that every
OpenGL-shaped instinct is backwards.

**Consequence that bites immediately:** "behind everything" is the *largest*
depth when the camera looks along +Z. Put a backdrop on the wrong side and it
either paints over the whole scene (it is nearer than everything else) or
disappears without trace (it falls in front of the near plane and the GPU clips
it). Which sign means "far" depends on which side the camera sits, so check the
camera before picking a backdrop depth.

glTF assets are authored Y-up right-handed. `level.load` converts them by
rotation (`rightHanded: true` is its default), so you do not apply a flip
yourself. The **`Mesh` constructor defaults `rightHanded` to `false`**, which
bridges by mirroring instead — geometry you hand to a `Mesh` directly comes in
flipped left/right unless you pass `rightHanded: true`. See
`melonjs-3d-assets`.

## Opting in

3D starts with the camera class, and nothing else has to change. Set it once on
the `Application`:

```js
import { Application, Camera3d } from "melonjs";

const app = new Application(1024, 768, {
    parent: "screen",
    cameraClass: Camera3d,      // ← the opt-in
});
await app.init();
```

That flips the world's sort to `"depth"`, switches the broadphase to a 3D index,
and renders sprites and meshes with perspective projection. `Camera3d` extends
`Camera2d`, so follow, fade, shake and post effects all still work (follow with
a difference, see the camera traps).

### Keep the camera, do not fish it back out

`app.viewport` is the **active stage's** default camera, so it is typed
`Camera2d`: a stage overrides the application's `cameraClass`, and the
built-in loading screen does exactly that. Reading your `Camera3d` back out of
it therefore needs a cast, and a cast that is wrong while the loader is up:

```js
const camera = app.viewport as Camera3d;   // works, until it does not
```

Own it instead. Pass the camera in and keep the typed reference, and nothing
downstream ever narrows:

```js
class GameStage extends Stage {
    readonly camera: Camera3d;

    constructor(app) {
        const camera = new Camera3d(0, 0, app.renderer.width, app.renderer.height);
        super({ cameras: [camera] });
        this.camera = camera;
    }
}
```

A freshly built camera is named `"default"`, and a stage registers its
`cameras` by name, so this IS the stage's default camera: `app.viewport`
returns the same instance.

### The two patterns differ in LIFETIME, and that decides which you want

This is the part that bites. `cameraClass` builds a **fresh camera for each
stage**, which the engine does deliberately so "Camera3d state shouldn't
bleed across stages". An owned camera passed through `super({ cameras })` is
built once and lives as long as the stage object, which for a stage you
register with `state.set()` means as long as the application.

So anything you attach to the camera now outlives the visit:

```js
// in onResetEvent — runs EVERY time the stage is entered
app.viewport.addPostEffect(bloom);
```

With `cameraClass` that lands on a fresh camera each time and is harmless.
With an owned camera it stacks: a second bloom on the second visit, a third
on the third. The symptom is text and edges appearing to double or smear,
because the scene is being post-processed once per accumulated effect.

Note that `removePostEffect` DESTROYS the effect rather than detaching it, so
"just remove it on the way out" is not a free undo.

**Choose on lifetime, not on typing:**

| your effects / camera state are | use |
|---|---|
| set up per stage visit, in `onResetEvent` | `cameraClass` — fresh camera per stage |
| set up once, in the stage constructor | an owned camera in `super({ cameras })` |

If you want the typed reference but your setup is per-visit, keep
`cameraClass` and narrow once on reset:

```js
override onResetEvent(app) {
    const viewport = app.viewport;
    if (!(viewport instanceof Camera3d)) {
        throw new Error("this stage needs a Camera3d");
    }
    this.camera = viewport;   // typed, checked, and still fresh per visit
}
```

That is what the Earth Defender example does, and why: it attaches post
effects on every reset and never removes them.

Narrowing beats asserting wherever you read the shared slot: the language
verifies `instanceof`, and fails loudly if the application was never given a
`cameraClass`, where a cast fails silently at the first 3D call.

Per-stage opt-in also works, which is useful when the loading screen is 2D:

```js
class GameStage extends Stage {
    constructor() {
        super({ cameras: [new Camera3d(0, 0, 1024, 768, { fov: Math.PI / 3 })] });
    }
}
```

## Camera traps

- **There is no sky.** The frame clears to `renderer.backgroundColor` (opaque
  black unless the renderer was created transparent), and `world.backgroundColor`
  clears over it when you set one — both are flat colours. Anything more is a
  backdrop renderable, screen-fixed or placed at a far depth.
- **Set the clip planes for your scene scale.** Defaults are near 0.1 / far 1000.
  Objects beyond the far plane clip or project with bad w-divides; a `near` that
  is too small wastes depth precision and distant props z-fight. Use
  `camera.setClipPlanes(near, far)`.
- **`camera.pos.set(x, y)` is 2-argument and zeroes z.** Use
  `camera.setPosition(x, y, z)`, which leaves the depth untouched when `z` is
  omitted; `camera.depth` is the z accessor if you only want that.
- **`lookAt(target)` solves pitch and yaw only**, so on its own it cannot
  express "up is this direction" and it leaves `roll` alone. Pass an up to
  bank the horizon too: `camera.lookAt(target, up)`, where `up` is what should
  appear UP ON SCREEN. This engine renders Y-down, so a level horizon is
  `(0, -1, 0)`. There is deliberately no default, because giving one would
  silently level every camera that had banked its own horizon.
- **When the game already has all three axes, hand them over**:
  `camera.setBasis(right, up, forward)`, the writable counterpart of
  `getBasis`. The case that needs it is a view over a curved surface, where up
  is the surface normal and differs at every point, so no pitch and yaw pair
  expresses it and integrating towards one drifts and gimbals at the poles.
  `setBasis` absorbs a triple that has drifted off orthonormal rather than
  leaving the camera holding something that is not a rotation, and it does not
  care what the axes are scaled to: a direction is a direction, so anything
  from a denormal to 1e300 resolves the same way. Note its `up` is the camera's
  local +Y column, which under Y-down points DOWN the screen: the opposite
  sense to `lookAt`'s, and one negation apart.
- **`worldToLocal` does not project.** It is a 2D camera's offset subtraction.
  To pin a label or marker to a point in the scene use
  `camera.worldToScreen(point, out?)`: it takes a `Vector3d`, applies the
  projection and returns a `Vector2d` in the camera's pixels (y down), or
  `null` behind the camera. See `melonjs-camera-and-drawing`.
- **`follow()` tracks exactly.** Under a `Camera3d` the camera sits at the
  target's position plus `followOffset` (world space, set with
  `camera.setFollowOffset(x, y, z)`) every frame. The 2D follow's axis,
  deadzone and damping are not applied. For a damped chase camera, leave the
  target unset and move the camera yourself (`math.damp`, or `slerp` below for
  its facing).

## Orbiting a point: `orbit`

`camera.orbit(target, yaw, pitch, distance)` places the camera on a sphere
around a point, looking at it: the camera of a model viewer, a level overview,
a turn-table, a third-person view. The angles are the camera's own `yaw` and
`pitch`, which it keeps: `lookAt` the other way round (that one keeps the
position and finds the angles, this one keeps the angles and finds the
position). A **negative** `pitch` looks down, from above the point.

Keep the three numbers in your own state and call `orbit` again when they
change. A drag reads screen coordinates (`gameScreenX` / `gameScreenY`), not
world ones, which move with the camera; clamp the pitch short of a quarter
turn; ease toward where the player asks with `math.damp`:

```js
const view = { yaw: 0.6, pitch: -0.4, distance: 900 };
const want = { ...view };
let dragging = false;
let lastX = 0;
let lastY = 0;
input.registerPointerEvent("pointerdown", camera, (ev) => {
	dragging = true;
	lastX = ev.gameScreenX;
	lastY = ev.gameScreenY;
});
// let go anywhere, on the canvas or off it
event.on(event.POINTERUP, () => {
	dragging = false;
});
input.registerPointerEvent("pointermove", camera, (ev) => {
	if (!dragging) return;
	want.yaw += (ev.gameScreenX - lastX) * 0.005;
	want.pitch = math.clamp(want.pitch - (ev.gameScreenY - lastY) * 0.005, -1.4, 1.4);
	lastX = ev.gameScreenX;
	lastY = ev.gameScreenY;
});
input.registerPointerEvent("wheel", camera, (ev) => {
	want.distance = math.clamp(want.distance * (1 + ev.deltaY * 0.001), 200, 4000);
});
// in update(dt), dt in ms
for (const k of ["yaw", "pitch", "distance"]) {
	view[k] = math.damp(view[k], want[k], 8, dt / 1000);
}
camera.orbit(model.pos, view.yaw, view.pitch, view.distance);
```

Release the three pointer events (`input.releasePointerEvent`) and
`event.off` the release when the stage ends. `orbit` places the camera once: a camera with a `follow()` target is put
back at the target on its next update, so orbit with no target set.

## Orthographic projection: the isometric look

`camera.projection = "orthographic"` (or `projection: "orthographic"` in the
`Camera3d` options) keeps everything 3D — depth buffer, lighting, fog, ground
shadows, billboards, sprites and particles at their depth, culling, picking,
glTF scenes — and drops the
foreshortening (20.16). Parallel edges stay parallel and a prop is the same
size at the back as at the front: the look of an isometric tactics, builder or
diorama game, without isometric tile maths.

```js
const camera = app.viewport;              // cameraClass: Camera3d
camera.projection = "orthographic";
camera.orthoHeight = 900;                 // world units tall, at zoom 1
// true isometric: a quarter turn of 45°, looking down atan(1/√2) ≈ 35.26°
// (a negative pitch looks down), 1800 units from the point it looks at
const yaw = Math.PI / 4;
const pitch = -Math.atan(1 / Math.SQRT2);
camera.orbit({ x: 0, y: 0, z: 0 }, yaw, pitch, 1800);
camera.setClipPlanes(50, 6000);
```

- **`orthoHeight` frames the view, `zoom` zooms it.** `orthoHeight` is the
  height of the view in world units at zoom 1 (the width follows the aspect),
  defaulting to the camera's height in pixels, one unit per pixel. `zoom`
  divides it, as on a `Camera2d`: `zoom = 2` shows half as much world, and
  `orthoHeight` still reads what was set. `fov` is ignored; a perspective
  camera ignores `zoom` (narrow its `fov` instead).
- **`orthoWidth` keeps the width instead.** Set it (or pass it as an option,
  instead of `orthoHeight`) and the view's width survives every resize while
  the height follows the aspect: a board that must always fit across a phone
  held upright. Whichever of the two was set last is the one kept; the other
  reads what it works out to. `zoom` divides both.

```js
camera.orthoWidth = 1200;   // the board's width always fits, portrait or landscape
```
- **Still stand the camera back.** It is placed and pointed as a perspective
  one is: `near` / `far` are measured from it, so something behind it is
  clipped, and specular highlights are measured from its position.
- **Switching at run time** keeps the camera where it is; only the projection
  changes. To make the two frame alike, give perspective
  `fov = 2 * atan(orthoHeight / 2 / distance)`.
- Picking works the same: `screenToRay` returns parallel rays, one per pixel,
  each starting on the camera's plane.

## Where an up vector earns its keep

Three cases. In the first two, `lookAt(target)` on its own is already right and
an up would be noise. The third is the one it exists for.

```js
// 1. ordinary third-person: world up never changes, so say nothing
camera.setPosition(x, y, z).lookAt(player);

// 2. a deliberate dutch angle: this is a ROLL, not an up vector
camera.lookAt(player);
camera.roll = Math.PI / 32;

// 3. a view over a curved surface: up is the surface normal, and it is
//    different at every point on the globe. No pitch and yaw pair expresses
//    it, and integrating towards it drifts and gimbals over the poles.
const up = player.pos.clone().sub(planetCentre).normalize();  // surface normal
camera.setPosition(eye.x, eye.y, eye.z).lookAt(player, up.negate());
```

Note the `negate()` in case 3. The surface normal points away from the planet,
which is the direction the player's head points, and `up` wants what should
appear UP ON SCREEN. This engine renders Y-down, so `(0, -1, 0)` is a level
horizon and a world-space "up" direction has to be handed over in that sense.
Get it backwards and the view is upside down, which is the single most likely
mistake with this argument.

If the game already computes all three axes, skip the solve entirely:

```js
// a surface frame the game is already maintaining
camera.setBasis(right, up, forward);
```

`setBasis` takes the camera's OWN columns, where `up` is local +Y and so points
down the screen: the opposite sense to `lookAt`'s, one negation apart. It also
absorbs a frame that has drifted off orthonormal, which one integrated over
thousands of steps will have.

**A camera posed this way and a world rotated into a fixed camera's frame are
the same picture.** If a game already transforms its world into view space by
hand, there is nothing to gain by switching; the value of `setBasis` is not
having to write that transform in the first place.

## Turning a direction: `slerp`, not `lerp`

`lerp` walks the straight line between the two tips, which passes INSIDE the
sphere. The result points the right way at both ends, lingers near them, rushes
the middle, and comes out shorter than either input as it crosses the midpoint.
On a camera swing that reads as a lurch; on a body walking over a globe it dips
into the surface.

`Vector3d#slerp` turns along the great circle instead, at a constant angular
rate, and carries the length across linearly, so two unit vectors give back a
unit vector and nothing needs renormalizing.

```js
// a turret, a camera, a ship: a facing chasing another facing
facing.slerp(toTarget, 0.25);

// frame-rate independent, the same shape as math.damp
facing.slerp(toTarget, 1 - Math.exp((-6 * dt) / 1000));
```

`ObservableVector3d` has it too and fires its callback ONCE, so
`renderable.pos.slerp(...)` is one notification rather than three.

**`Vector2d` has the same method**, and it is not a cut-down copy: in 2D the
whole turn is one signed angle, so there is no sine to divide by and no
degenerate near-parallel case at all. What it buys a 2D game is the wrap: a
heading damped as a NUMBER from 170 degrees to -170 degrees sweeps the long 340
instead of the short 20, and an arc between directions cannot do that.

Two degenerate pairs are handled inside rather than left to the caller, and
both turn up in ordinary game code:

- **the same direction**, where every path between them is the same path.
- **opposite directions**, where infinitely many great circles pass through
  both and none is the shorter way round. The textbook formula divides by a
  vanishing sine here and hands back `NaN`, which propagates into a position or
  a matrix and the object disappears. `slerp` picks a stable perpendicular and
  turns through half a circle instead.

That second case is why a hand-rolled version is a liability rather than a
shortcut: anything orbiting a planet reaches the antipode of where it started,
every run.

**`math.damp` for a scalar, `slerp` for a direction.** Same job, different
space; what `damp` cannot do is keep a vector on the sphere.

## Depth sorting

Under `Camera3d` the world sorts on `"depth"` **every frame** (recursively), so
unlike 2D you *can* assign `depth` after `addChild` and it will reorder. That is
the one place where the usual z-ordering rule is relaxed — see
`melonjs-renderables` for the 2D rules, which still apply everywhere else.

You will often *have* to. A `Container` has `autoDepth: true` by default, so
`addChild(child)` with no explicit z **overwrites `pos.z` with the child's
index** — a real world depth in a 3D scene, and never the one you wanted. Pass
it (`world.addChild(mesh, z)`), or set `mesh.depth` afterwards. The glTF
importer turns `autoDepth` off on the container it loads into for this reason.

A `Container`'s depth carries to its children when they are drawn, as it
already did for culling and the sort: a group at depth 400 draws its sprites
and meshes 400 units further away. One more reason to give containers an
explicit z.

**`floating` does not opt out of this sort.** It skips the camera *transform*,
not the depth *order*. A floating child is ordered by `|pos.z|` alone — its
`pos.x/y` are screen pixels, and the camera does not move relative to it — so
the magnitude is the distance and the sign is ignored:

```js
world.addChild(hud, -150);       // small -> nearer than anything -> on top
world.addChild(skybox, -10000);  // large -> farther -> behind everything
world.addChild(skybox, 100000);  // equally far: sign does not matter
```

Both hold at any camera position. A HUD given the huge z that would put it on
top in 2D lands at the far end of the level instead, with the scenery drawing
over it. Pointer events follow the same order (20.16): of two overlapping
floating regions, the one at the smaller depth is asked first.

## Transparency

A mesh fades by setting its opacity — there is nothing else to switch on:

```js
ghost.setOpacity(0.4);
```

Meshes render in two phases. The **opaque pass** writes depth in sort order; the
**transparent pass** replays afterwards, back-to-front, blending and writing no
depth. A draw lands in the second whenever its alpha is fractional.

That default matters because the opaque path writes premultiplied colour with
blending off, so a faded mesh that stays there (as every one did before 20.4)
comes out **darkened toward black** rather than see-through — the background
contributes nothing.

**`transparent: true`** when the transparency is in the TEXTURE rather than the
opacity — a soft-edged glow, smoke, a glTF material with `alphaMode: "BLEND"`.
The automatic check reads the draw's alpha and cannot see into a texture. Watch
`alphaCutoff` here: it discards texels *before* blending sees them, so a soft
edge needs a low cutoff (`Sprite3d` drops its own default to `1/255` when you
set `transparent: true`). The cutoff thresholds the MATERIAL's alpha, not the
drawn alpha, so a fading cutout mesh keeps its shape instead of disappearing at
its own threshold.

The glTF loader does **not** set this for you: one loaded mesh can merge several
materials and the flag routes the whole mesh, so a `"BLEND"` material sharing
geometry with an opaque one would drag the opaque half into the transparent pass.

**`transparent: false`** pins a mesh to the opaque pass however it is faded.

### `depthTest: false` for something with no surface to be occluded on

`transparent` decides the PASS, and the transparent pass turns depth *writing*
off on its own so overlapping blended draws blend instead of fighting. Whether
geometry in front of a mesh **hides** it is a separate question, and
`depthTest` is where you answer it. The default, `true`, is what you want for
anything genuinely in the scene — a muzzle flash behind a wall should still be
behind the wall, and this is not a synonym for "additive".

Set it `false` for a mesh standing in for a screen-space effect: an additive
glow carrying a world position only so it can sort and move with the thing it
belongs to. A world-space caption billboarded over a prop wants it for the
same reason, since it has no surface for the prop's own foliage to be in front
of. Left depth tested, a flat billboard is sliced along a hard straight
line the moment any geometry is nearer at some pixel. That shows up worst
around something round — a glow on a rock near a planet's limb gets cut,
and no offset escapes it, because the near surface bulges further toward the
camera than any offset you would dare apply.

```js
const halo = new Sprite3d(0, 0, {
    image: glowTexture,
    width: rock.radius * 3, height: rock.radius * 3,
    billboard: "spherical",
    blendMode: "additive",
    transparent: true,     // the blended pass
    alphaCutoff: 0,        // do not cut the soft falloff
    depthTest: false,      // and do not let the world slice it
});
```

Honoured in the **transparent pass only**, on both GPU backends: a mesh drawn
in the opaque pass ignores it, so pair it with `transparent: true` as above.
The Canvas renderer has no depth buffer and ignores it.

A mark that lies **on** a surface, such as a highlight on a floor tile, is the
opposite case: `depthTest: false` would show it through the walls in front of
it. It wants `overlay` (below), which keeps the depth test.

Blending uses the renderable's existing `blendMode`, so a glow is one property.
The advanced modes (`"overlay"`, `"difference"`, and the rest that need a
compositing pass) fall back to `"normal"` here, on both backends:

```js
const glow = new Mesh(0, 0, {
    ...quad, texture: glowTexture,
    transparent: true, blendMode: "additive", alphaCutoff: 0,
});
```

| | |
| --- | --- |
| sorting | **per object**, by distance from the camera |
| intersecting transparent meshes | may pop as the camera moves — split them, or accept it |
| `InstancedMesh` | sorts as **one** object; instances draw in buffer order |
| needs | a GPU backend and a `Camera3d` |

Ground shadows ride the same pass — a blob is a decal, and decals are its first
client rather than a feature of their own.

### A mark laid on a surface: `overlay`

A highlight on the selected floor tile, a road marking, a scorch mark, a
painted sign: a flat mesh laid exactly on another is at the same depth as the
surface under it. Left opaque, it shows only when it happens to be drawn after
that surface, and where the two do not share their vertices it flickers as the
camera moves (z-fighting). Say what it is instead:

```js
const highlight = new Mesh(x, 0, {
    ...tileGeometry,          // the same quad as the tile, or a smaller one on it
    texture: "highlight",
    overlay: true,
});
selected.overlay = true;      // or on a mesh that already exists
```

An overlay is drawn in the transparent pass, after every opaque mesh, and
depth tested as if slightly nearer the camera, so it shows on its surface at
any distance and angle and is still hidden by what stands in front of it. It
writes no depth, blends by its alpha (a texture that fades at its edges
works), and `transparent` is ignored on it. It is lit and fogged like any
mesh, but **not picked and casts no ground shadow** by default: a click on a
highlighted tile picks the tile, and `pickable: true` or
`castGroundShadow: true` say otherwise. `Sprite3d` takes it too, for a flat
(non-billboard) sprite used as a mark, and drops its `alphaCutoff` to `1/255`
as for `transparent`.

Lay it **on** the surface: a lift to keep it visible is what this replaces,
and one big enough to stop the flicker floats visibly up close. The nudge is
a slope-scaled depth bias, so at a grazing angle a wall standing within a few
units in front of an overlay can let one row of its pixels through at the
wall's base. Like `transparent`, it needs a GPU backend and a `Camera3d`; the
Canvas renderer draws it like any mesh.

**`Trail3d`** is the transparent pass's other obvious client: a camera-facing
ribbon for an exhaust streak, a speed trail or a tyre mark. It is a `Mesh`, so
it sorts and fogs with everything else here, and like the rest of this tier it
needs a `Camera3d`. `Trail` is the 2D one and stays flat under a perspective
camera. See `melonjs-particles-and-trails`.

## Distance fog

Off until you ask for it, and one call on the camera:

```js
camera.setFog({ near: 2000, far: 7000 });   // linear: name the two distances
camera.setFog({ mode: "exp2", density: 4e-4 }); // or one density
camera.setFog(null);                         // off
```

It is the cheapest thing that stops a 3D scene reading as flat cut-outs, and it
lets props arrive at the far plane without a visible edge.

**Every parameter is optional, and the omitted ones track live.** Distances
default to the camera's own clip planes, so fog cannot silently disagree with
them after a later `setClipPlanes`. The colour defaults to
`renderer.backgroundColor` and follows it, so geometry dissolves into whatever
sky you already set — including through a day/night fade. Pass `color` only
when the fog should deliberately differ from the backdrop:

```js
camera.setFog({ far: 5000, color: "#8899aa" });
```

A `Color` is held by reference, so mutating it animates the fog.

**Height falloff** makes mist pool in low ground instead of hanging at every
altitude equally — the difference between fog reading as weather and as a global
desaturation:

```js
camera.setFog({ near: 1200, far: 7000, fogHeight: 0, heightFalloff: 0.0015 });
```

`heightFalloff` defaults to **0**, which is uniform fog — not a special case,
the same integral with the dial at zero, so leaving it out changes nothing.
Render space is **Y-down**, so `fogHeight` is the floor and density rises
*below* it; every published form of this formula assumes Y-up and has the
opposite sign.

Fog is measured **radially** from the camera and applied **per fragment**, so
it does not slide as the camera turns and does not band across large triangles.
It lives on the camera, so a split-screen or minimap view fogs independently —
and a `Camera2d` never fogs at all.

**Per object:** `fog: false` exempts a mesh however far away it is — for a
waypoint or objective marker that has to stay readable. It exempts the mesh and
not the ground shadow it casts: a blob is a mark on the floor and fogs with the
floor. Emissive surfaces fog
like everything else (light travelling through fog is attenuated too), so a
neon sign that should punch through wants `fog: false`, not a brighter
emissive.

Only meshes fog. 2D content, HUDs and `floating` renderables never reach the
mesh shaders, so a screen-space overlay stays clean with no work.

**A custom mesh shader is not fogged unless it asks to be.** Fog is compiled
into the engine's own mesh programs — `#define FOG` on WebGL, an `enable_fog`
overridable constant on WebGPU — and a shader you supply is yours: the engine
binds it as written and never substitutes a fogged variant. So a mesh given its
own `GLShader` keeps full contrast while the scene around it recedes. It is
safe — nothing throws, and the camera's fog is simply not applied — but it is
usually surprising.

A hosted `ShaderEffect` is the other case and needs nothing: its body is
spliced into the engine's own mesh program as a colour hook, and fog is applied
to the hook's result, so such a mesh fogs like any other.

To opt in, declare the same uniforms and the engine will feed them, because the
fog values are pushed to any mesh program that declares them rather than only to
the built-in ones:

```glsl
uniform vec3 uFogColor;   // straight (unpremultiplied) fog colour
uniform vec4 uFogParams;  // x = mode (0 off / 1 linear / 2 exp2),
                          // y = near, z = 1/(far - near), w = density
uniform vec4 uFogHeight;  // height falloff: xyz = falloff x world-up axis,
                          // in VIEW space; w = pre-baked altitude term
```

Your shader measures the distance itself. Hand the fragment stage the
view-space position, `(uViewMatrix * uModelMatrix * vec4(aVertex, 1.0)).xyz`,
and take its `length` there, radially so the fog does not swim as the camera
turns. Taking the length in the vertex stage instead fogs a large triangle as
far as its corners, because a distance does not interpolate across a triangle
and a position does. The blend must scale the fog colour by the fragment's own
alpha, `mix(uFogColor * a, rgb, f)`, because `vColor` arrives premultiplied.
Mixing toward the unscaled colour haloes every alpha-cutout edge.

`uFogHeight` is only needed to honour `heightFalloff`, and is fed only to a
program that also declares `uFogParams`. The engine's own shaders multiply the
distance by `uFogHeight.w * (exp(k) - 1.0) / k`, with `k = dot(uFogHeight.xyz,
viewPos)` and the factor taken as `uFogHeight.w` when `k` is near zero. Leave it
out and your mesh fogs uniformly at every altitude.

The flip side is the reason fog costs nothing when unused: with no camera fog,
the mesh programs are compiled without any of it, on both backends. It is not a
branch that is skipped at runtime — the code is not there.

## Meshes

```js
const cube = new Mesh(x, y, {
    model: "cube",          // a preloaded OBJ name — no built-in primitives
    texture: atlas,         // TextureAtlas, image, or a preloaded image name
    width: 64, height: 64,
    cullBackFaces: true,    // the default
    lit: true,
});
```

**A mesh pivots about its model origin `(0, 0, 0)`, not an anchor point.** Under
`Camera3d` it opts out of the anchor offset entirely, so `anchorPoint` is inert
there — place the origin where you want the pivot at authoring time, or nest the
mesh under a transformed parent. The anchor is only honoured on the legacy
2D-camera path. `Sprite3d` is the exception: it bakes its `anchorPoint` into
the quad's vertices, so a `"bottom"` anchor works under either camera.

### Material settings

What a material file can state is also a setting, so a hand-built mesh gets the
same surface. All but `baseColorFactor` are GPU-only; the Canvas renderer
ignores them.

| setting | what it does | needs |
|---|---|---|
| `emissive: [r, g, b]` | self-illumination added on top, 0..1 (above 1 for an HDR glow) | nothing, lit or unlit |
| `specular: [r, g, b]` + `shininess` | a highlight; `shininess` 0, the default, turns it off however bright `specular` is | `lit`, a `Light3d`, normals |
| `normalMap` | tangent-space relief, a loader key or image (see Lighting below) | `lit` and a `Camera3d` |
| `alphaCutoff` | discard texels below this alpha: foliage, fences | nothing |
| `alphaMap` | per-texel opacity, multiplied in before the cutoff | a non-zero `alphaCutoff` |
| `baseColorFactor` | a LINEAR colour, encoded into `tint` (see `melonjs-3d-assets`) | nothing |
| `uvScale` / `uvOffset` / `uvRotation` / `uvPivot` | move the texture over the surface: tile, scroll, turn, play a flipbook (see the UV transform below) | nothing |
| `uvMapping` + `uvBlendSharpness` | project the texture along the world's or the mesh's axes instead of its texture coordinates (see world mapping below) | a `Camera3d` |
| `toonBands` | cel shading: the light cut into this many flat bands, a hard specular spot | `lit`, a `Light3d` |
| `outlineWidth` + `outlineColor` | an ink line round the silhouette, in world units | a `Camera3d` |

`emissive`, `specular` and `shininess` can be changed after construction too;
`setBaseColorFactor()` is the method form of the last row.

A `ShaderEffect` can shade a mesh as well: `mesh.addPostEffect(fx)` splices it
into the mesh shader as a colour hook on both GPU backends, so the mesh keeps its
placement, cutout, lighting and fog. A few builtins are unavailable there, and an
`InstancedMesh` cannot host one; both warn once. See
`melonjs-effects-and-shaders`.

### Toon shading and outlines

The cartoon look is a few settings (20.16), all off by default:

```js
const hero = new GLTFModel(loader.getGLTF("hero"), {
    scale, lit: true,
    toonBands: 3,            // shadow, mid-tone, lit
    outlineWidth: 3,         // world units (pixels)
    outlineMode: "screen",   // or keep 3 pixels on screen, near or far
    outlineColor: "#1d1a2b", // Color, CSS string, or [r, g, b] in 0..1
    rimLight: 0.5,           // a glow along the silhouette
    rimColor: "#9fd8ff",     // same forms as outlineColor
});
// or per mesh, at any time
crate.toonBands = 2;
crate.outlineWidth = 0;      // off
```

- **`toonBands`** cuts the lit shading into flat bands from unlit (the ambient
  alone) to fully lit, with the light's terminator on a band edge, and turns a
  specular highlight into a hard-edged spot. Under 2 is smooth shading. It
  needs `lit` and a `Light3d` with a direction: an ambient-only scene has
  nothing to band.
- **`outlineWidth`** draws an *inverted hull*: a copy of the mesh pushed out
  along its normals and turned inside out, so only its rim shows. It costs
  one more draw per outlined mesh. The outline is the **silhouette** only;
  creases inside it are not inked. Normals are averaged where vertices share
  a position, so a hard-edged model still gets a closed line, and the hull
  follows the geometry — a skinned character's outline bends with it.
- **`outlineMode: "screen"`** measures `outlineWidth` in screen pixels
  instead of world units: under a perspective camera a world-unit line thins
  with distance like the mesh, a screen one stays as thick as set, and a
  zoomed orthographic camera does not thicken it. It is measured at the
  middle of the mesh, so a long wall seen end-on is inked thicker at its far
  end. A mesh moving in depth rebuilds its hull when the width changes by
  more than about 2%.
- **`rimLight`** adds a glow along the silhouette, where the surface turns
  away from the camera, in `rimColor` (white by default) at that strength:
  `1` is the full colour, more overdrives it. It is added on top of the
  lighting, like `emissive`, so it also picks a model's shadowed side out of
  a dark background; with `toonBands` it is a hard-edged band instead of a
  gradient. Lit meshes only (`lit` and a `Camera3d`); it reads the mesh's
  normals, so flat normals facing the camera give no rim.
- The hull is built from the mesh's normals, so **a model wound inside out
  (normals pointing in) draws its outline OVER itself**; fix the export.
- Not drawn by an `InstancedMesh` or a `Sprite3d`; `Camera3d` only.
- `GLTFModel`, `level.load` and `GLTFScene` take `toonBands`, `outlineWidth`,
  `outlineColor`, `outlineMode`, `rimLight` and `rimColor` for every part at
  once.

### Many copies of one model: plain meshes group by themselves

Opaque meshes that share a model and a material are drawn as **one instanced
draw** on WebGL 2 and WebGPU, without any change to the game. A hundred crates
are still a hundred `Mesh` objects, each with its own position, rotation,
scale, `tint`, depth sort, ground shadow, picking and `removeChild`; only the
draw calls collapse.

Meshes share a draw when, in the same frame and the same camera, they have:

- **the same geometry by content**: the same vertices, UVs, normals and
  indices. Every mesh built from one model qualifies, however it was built.
- **the same texture image object** and the same material settings (`lit`,
  `fog`, `alphaCutoff`, the UV transform, culling, the lighting terms).
  `tint` and the transform may differ.
- **the same transform above them**: meshes under two containers that are
  placed differently draw apart.

These meshes draw on their own, as before:

- transparent meshes (they are sorted and blended one by one);
- meshes with `depthTest: false`;
- a mesh with a `ShaderEffect` or a custom shader;
- a mesh whose geometry was edited (`needsUpdate`, `setVertexColor`), and so
  an animated `Sprite3d`, whose frames edit its UVs;
- a multi-material glTF primitive.

A mesh with an outline (`outlineWidth`) still groups; its outline hull draws
on its own.

Turn it off for the whole game with `autoInstancing: false` in the
`Application` settings, or for one mesh with `mesh.autoInstancing = false`
(`true` turns it on for that mesh when the game has it off). Either way the
picture is the same, with the one exception below.

**Grouped meshes may draw in a different order.** Opaque meshes are drawn
group by group, which the depth buffer makes invisible everywhere but one
case: two opaque surfaces at **exactly** the same depth, where the one drawn
last shows. An opaque highlight on the same quad as the tile under it is that
case. Make the highlight an `overlay` (see "A mark laid on a surface" above),
which also stops it flickering; `autoInstancing = false` on it keeps it in its
place among the others, but does nothing for the flicker.

**Mesh draws wait for the batcher to flush.** Code that reads pixels in
the middle of a frame (a test, a screenshot tool) calls `renderer.flush()`
first, as it already had to for sprites.

**It saves the draw calls, not the cost of each object.** Every `Mesh` still
has its own update and draw in the scene graph, and its own working arrays
the size of its model (about 30 kB for a 500-vertex model). For thousands of
objects the
game addresses one by one (collectibles, enemies, pickable props), keep plain
meshes. For tens of thousands of pieces of scenery, an `InstancedMesh` is one
object for the whole set.

### InstancedMesh, and when it is the wrong tool

**`InstancedMesh`** draws one mesh many times in a single draw call — the
difference between a hundred trees and a hundred thousand. glTF scenes using
`EXT_mesh_gpu_instancing` load as one automatically; by hand it is a `Mesh`
with a count:

```js
const trees = new InstancedMesh(0, 0, { ...treeGeometry, instanceCount: 400 });
const at = new Matrix3d();               // one scratch, reused
for (let i = 0; i < trees.instanceCount; i++) {
    at.identity().translate(x, y, z);
    trees.setInstance(i, at);
}
world.addChild(trees, 0);

trees.visibleInstanceCount = 120;        // draw fewer, without re-uploading
```

It is not a free upgrade. One `InstancedMesh` is **one geometry and one
material**, and four things move from per-object to per-group:

| | with `Mesh` | with `InstancedMesh` |
| --- | --- | --- |
| depth sort | each object sorts on its own `pos` | the whole set has **one** sort key |
| ground shadow | one blob per object | one instanced draw for the set |
| removal | `removeChild`, indices unaffected | `removeInstance(i)` swaps the **last** instance into the hole, so any index you were holding is now wrong |
| colour | `tint` per object | needs `instanceColors: true` and `setInstanceColor(i, …)` |

So the question is not "how many are there" but **"does the game address them
individually"**:

- **Scenery — instance it.** Trees, rocks, grass, debris: the game never asks
  about one of them.
- **Collision-tested props — still fine.** You test against positions you
  already own; instancing only changes how they are *drawn*.
- **Collectibles and enemies — usually not.** Anything removed one at a time
  makes `removeInstance`'s swap your problem: you have to keep an index↔object
  map and repair it on every removal. At small counts a pooled `Mesh` each is
  less code and no slower.

Plain meshes of one model already share their draws (see above), so what
`InstancedMesh` saves on top is the per-object cost: one scene-graph object
instead of thousands. Reach for it when the count is in the tens of thousands,
or when the objects are pure scenery and it costs nothing to.

## Normals are generated for you

A `lit` mesh needs per-vertex normals for the shader to light with. Supply them
if you have them; **omit them and the engine computes them from the geometry**:

```js
const mesh = new Mesh(x, y, { vertices, uvs, indices, lit: true });
// normals derived from the triangles — nothing else to do
```

You do not choose flat or smooth, because the geometry already decides. Face
normals accumulate into their vertices weighted by area, so where faces **share**
a vertex they average and the surface shades smoothly, and where every triangle
carries its **own** three vertices — a triangle soup, which is how most
hand-built geometry comes out — each vertex belongs to one face and the result
is that face's normal, so it shades flat. Want faceted edges: duplicate the
vertices. Want smooth: share them.

An explicit `settings.normals` always wins, and an unlit mesh gets none — there
would be nothing to read them.

**A lit mesh with no normals used to render fullbright** (before 20.4), which
looks like the lighting is broken rather than absent. If an older scene suddenly
picks up shading, that is why.

## Colouring a mesh

There are four levels, and picking the wrong one is the usual reason a colour
"does not apply". They all multiply together.

| level | how | use for |
|---|---|---|
| whole object | `mesh.setTint("#ff8800")`, or `mesh.tint.setColor(r, g, b)` | flash on hit, team colour, fading one object |
| per vertex | `settings.vertexColors`, or `mesh.setVertexColor(i, color)` | a gradient *within* one mesh — distance haze, a darker crease |
| per material | a multi-material OBJ + MTL | a model whose parts differ: each `Kd` is baked into the vertex colours, and only a different `map_Kd` costs a draw (one per `textureGroups` entry) |
| per instance | `new InstancedMesh(…, { instanceColors: true })` then `setInstanceColor(i, color)` | a thousand copies that differ |

**`tint` is per object.** That is the trap: build a terrain as one big mesh and
you can tint the whole valley or none of it. Anything that varies *across* a
single mesh is per-vertex.

```js
// fade a procedural terrain toward the sky the further out it goes
const ground = new Color(217, 230, 244);
const sky = new Color(207, 230, 247);
const haze = new Color();
for (let i = 0; i < mesh.vertexCount; i++) {
    const t = Math.min(1, mesh.originalVertices[i * 3 + 2] / 6000);
    mesh.setVertexColor(i, haze.copy(ground).lerp(sky, t));
}
```

Supply the whole array at construction when you already have it —
`vertexColors` takes a packed `Uint32Array` (the form the batchers read, so no
conversion) or one `Color` per vertex. A length that does not match
`vertexCount` **throws**; it is not padded, because a short array would leave
the tail of the mesh mis-coloured and that reads as a lighting bug.

Mutating the array directly is fine, but say so afterwards:

```js
mesh.vertexColors[i] = color.toUint32(color.alpha);
mesh.needsUpdate = true;   // the retained Camera3d path uploads once
```

`setVertexColor` does that for you. Skip it and the colour applies under a 2D
camera and silently does not under `Camera3d`.

On a lit mesh the colour multiplies the **lit** result, so it behaves as albedo
rather than as an emissive override — a vertex colour will not make an unlit
face bright.

`alpha` hides a mesh as it hides anything else: below 1/255 the draw is skipped.
A fractional `alpha` fades it, through the transparent pass described under
Transparency above, which needs a `Camera3d` on a GPU backend. Without that pass
(a 2D camera on a GPU backend, or `transparent: false`) the mesh path does not
blend, and a faded mesh darkens instead of turning see-through.

## Moving a texture over a mesh: the UV transform

Four settings move a mesh's texture over its surface without touching the
geometry. They are read at every draw, like `tint`, and applied by the
shader, so changing them every frame costs nothing: scrolling a river never
re-uploads it.

| setting | default | what it does |
|---|---|---|
| `uvScale` | `(1, 1)` | how many times the texture repeats: `[4, 1]` tiles it four times along U; `[1/4, 1/4]` shows a quarter of it |
| `uvOffset` | `(0, 0)` | shifts the texture, in texture units: 1 is its whole width (or height) |
| `uvRotation` | `0` | turns it, in radians, about `uvPivot` |
| `uvPivot` | `(0, 0)` | the point `uvRotation` turns about and `uvScale` scales from |

Each texture coordinate is drawn as `R·S·(uv − pivot) + pivot + offset`:
scaled first, turned next, both about the pivot, shifted last. With the pivot
at `(0, 0)` that is glTF's `KHR_texture_transform`.

`uvScale`, `uvOffset` and `uvPivot` are `Vector2d`s the mesh owns. Change them
in place (`mesh.uvOffset.x += 0.01`), or assign one number for both axes,
`[u, v]` or a `Vector2d`, which is copied: one settings object shared by many
meshes does not tie their textures together. A value that is not a finite
number throws, here and in `uvRotation` and `uvBlendSharpness`, set up front
or later.

```js
// a 2048 × 2048 floor with a 64 px stone texture, one stone every 64 units,
// with no subdivided plane to build
const floor = new Mesh(0, 0, {
    model: "plane", texture: "stone", width: 2048, height: 2048,
    uvScale: 2048 / 64,
});

// water and a conveyor belt: change the offset every frame
update(dt) {
    this.belt.uvOffset.x = (this.belt.uvOffset.x + dt * 0.0005) % 1;
    this.river.uvOffset.y = (this.river.uvOffset.y - dt * 0.0002) % 1;
    return true;
}

// a flipbook: a 4 × 4 sheet of 16 frames on one quad, a frame every 80 ms
screen.uvScale.set(1 / 4, 1 / 4);
const frame = Math.floor(time / 80) % 16;
screen.uvOffset.set((frame % 4) / 4, Math.floor(frame / 4) / 4);

// a radar sweep turning about the middle of its texture, not its corner
dial.uvPivot.set(0.5, 0.5);
dial.uvRotation += dt * 0.001;
```

What to know before using it:

- **Tiling needs a repeating texture, and gets one.** Coordinates past 1 tile
  only when the texture repeats. A mesh whose transform is anything but the
  identity samples with `"repeat"` unless `textureRepeat` says otherwise,
  decided at each draw, so a texture scaled or scrolled after construction
  tiles too. A `textureRepeat` you set always wins, so remove it (or set
  `"repeat"`) if a tiled texture comes out stretched at its edges.
- **A flipbook wants `textureRepeat: "no-repeat"`.** With repeat, frames along
  the edges of the sheet blend in texels from the opposite edge.
- **Wrap a scroll with `% 1` only when the texture is all that reads the
  coordinates.** A `ShaderEffect` hosted on the mesh receives the same
  shifted `uv`; one that computes a pattern from it (waves, a sine, noise)
  repeats at its own period, not at 1, so every wrap moves the pattern at
  once. Leave that offset unwrapped, or wrap it at a multiple of the
  effect's period.
- **Keep a scrolling offset small: wrap it with `% 1`.** It reaches the GPU as
  a 32-bit float, so an offset that grows for an hour loses the precision a
  smooth scroll needs and starts to step. Wrapping by a whole number of
  repeats changes nothing on screen.
- **Rotation and scale work about the pivot.** The default pivot is the
  texture's top-left corner (glTF's convention); a dial, a vortex or a zoom
  into the middle wants `uvPivot.set(0.5, 0.5)`. A positive `uvRotation`
  turns the image clockwise as it is laid out in its file.
- **Every texture of the mesh moves together**: the base texture, the
  `alphaMap`, the `normalMap` (the lighting follows, since the tangent frame
  comes from these same coordinates) and the coordinates a hosted
  `ShaderEffect` receives.
- **One transform per mesh.** A multi-material model moves all its materials
  together. An `InstancedMesh` moves every instance together: a different
  atlas frame or scroll phase per instance needs a custom shader reading
  `instanceData`.
- **On a glTF model it is set once.** `GLTFModel`, `level.load` and `GLTFScene`
  take `uvScale`, `uvOffset`, `uvRotation`, `uvPivot`, `uvMapping` and
  `uvBlendSharpness` and hand a copy to every part. To animate them afterwards, change each part, the model's
  `Mesh` children.
- **On a `Sprite3d`, only with a whole image.** Its settings take the four,
  and `uvScale: 3` tiles a seamless sky three times each way across one quad.
  A frame of a spritesheet or an atlas points inside a larger texture, so
  there the transform moves the whole atlas under the frame.
- **GPU backends only.** The Canvas renderer draws the coordinates as they
  are.
- **A custom mesh shader honours it only if it reads it.** In GLSL, declare
  `uniform vec4 uUVTransform; uniform vec2 uUVOffset;` and use
  `aRegion + vec2(dot(uUVTransform.xy, aRegion), dot(uUVTransform.zw, aRegion)) + uUVOffset`;
  in WGSL, `uMesh.uvTransform` and `uMesh.uvOffset`, both `vec4f` (the offset
  is its `.xy`), declared after `fogHeight` in `MeshUniforms` (see
  `GLShader`). Reading `aRegion` as it is ignores the transform. On a mesh
  with a `uvMapping` projection the same uniforms hold the projection's
  values instead (`[scale x, scale y, cos, sin]`, and the shift after the
  turn), so that expression does not apply there.

### World mapping: a texture with no texture coordinates

`uvMapping` projects the texture along three axes instead of reading the
mesh's texture coordinates, and blends the three by the surface's normal
(triplanar mapping):

```js
// a blockout level: every box tiles its planks at one plank per 64 units,
// whatever its size, with no texture coordinates to compute
const box = new Mesh(x, y, {
    model: "cube", texture: "planks", width: w, height: h,
    uvMapping: "world",
    uvScale: 1 / 64,
});
```

| `uvMapping` | the texture | for |
|---|---|---|
| `"uv"` (default) | follows the mesh's own texture coordinates | everything authored |
| `"world"` | is projected along the world's axes: it stays put as the mesh moves, and every surface shows the same density whatever its size | blockouts made of scaled boxes, terrain whose coordinates stretch on steep slopes, generated geometry with none |
| `"object"` | is projected along the mesh's own axes: it moves and turns with the mesh | a moving platform that carries its texture along |

- **`uvScale` counts repeats per unit**: `x` along both horizontal axes (x and
  z), `y` along the vertical, so `uvScale: 1 / 64` is one repeat every 64
  units, and `[1 / 64, 1 / 32]` stretches the texture twice as tall on the
  walls. `uvOffset` and `uvRotation` still apply after it; `uvPivot` is then
  measured in repeats. The texture repeats unless `textureRepeat` says
  otherwise.
- **`uvBlendSharpness`** (default 1) sets how sharply the projections blend
  where the surface turns: each weighs `|normal|` to that power. A box's faces
  are flat, so it changes nothing there; on rounded terrain, 4 to 8 keeps the
  cliffs and the ground apart with a harder seam, 0 blends all three evenly.
- **An unknown `uvMapping`** (`"World"`, `"triplanar"`) draws with `"uv"`, set
  up front or later, and the console names it once.
- **Each face reads the right way round from outside.** Walls stand upright
  (the image's top is up), and a floor reads with the image's top away from a
  camera looking along +z.
- **Needs a `Camera3d`.** Under a 2D camera the mesh's vertices are already on
  the screen, so it uses its own coordinates there; when the app's camera is
  2D the console says so once.
- **"world" is the space the mesh is placed in**, its container's: for a mesh
  in `app.world` that is the world. Inside a moved container the texture
  follows the container.
- **"object" measures in the geometry's own units.** A mesh fitted to its
  `width` (the default for `vertices` and `model`) spans one unit, so
  `uvScale` counts repeats across it; a glTF part (`normalize: false`) keeps
  its authored units, usually metres.
- **The base texture and the `alphaMap` are projected; a `normalMap` is not
  applied** while a projection is on, since its detail follows the mesh's own
  coordinates. The console says so once.
- **It draws through the lit pipeline, lit or not**, because the blend needs
  the surface's normals: an unlit mesh stays unlit there. A mesh without
  normals gets them generated (12 more bytes per vertex, and one upload when
  the mapping is switched on after construction).
- **Three texture reads per pixel** instead of one, six with an `alphaMap`, on
  the meshes that use it only.
- **On an `InstancedMesh`**, `"world"` projects each instance where it stands;
  `"object"` gives every instance the same placement of the texture.
- **The normals decide the blend, so they must be right.** A box whose
  vertices are shared between its faces has its normals averaged at the
  corners, and its faces show a blurred mix of the projections: give each
  face its own vertices, or raise `uvBlendSharpness`.
- Canvas draws the mesh's own coordinates, and a custom mesh shader does its
  own texturing.

## Moving a mesh in 3D

`Mesh` and `Sprite3d` inherit the ordinary `Renderable` transform helpers, and
both are already 3D:

```js
mesh.rotate(Math.PI / 2, new Vector3d(1, 0, 0));   // axis overload
mesh.scale(2, 1, 0.5);                             // z is a real argument
```

`rotate(angle)` alone is the 2D case (about Z); pass a `Vector3d` and it
rotates about that axis. Both write to `currentTransform`, a **`Matrix3d`**,
which `Mesh` folds into its model matrix — so orienting a mesh costs a matrix
update, not new geometry.

Under a `Camera3d` on a GPU backend the geometry is uploaded once and redrawn
from the GPU, so moving, turning, scaling or re-tinting needs no signal. Editing the geometry
itself does: after writing into `originalVertices`, the UVs, normals or
indices, set `mesh.needsUpdate = true`, or the change shows under a 2D camera and
not under the 3D one.

This matters most for the case it is least obvious for: a horizontal plane.
`Sprite3d` with `billboard: false` is a quad in the sprite plane — upright —
and the way to lay one flat (water, a road, a shadow decal) is to rotate it a
quarter turn about X, **not** to hand-build vertices. A `Sprite3d` bakes its
UVs from its atlas frame, so it does not tile: a surface that repeats its
texture across many world units is a `Mesh` with `uvScale` (see "Moving a
texture over a mesh" below), which needs no geometry of its own either.

## The opaque pass does not blend

Worth stating plainly, because the symptom does not look like a blending
problem: **the opaque mesh pass disables blending**, and a draw goes there
unless its alpha is fractional or it says `transparent: true`. A soft-edged
texture — a glow, a sun, a halo, anything with a gradient alpha — drawn at full
opacity composites as a hard-edged disc with a grey rim, which reads as a broken
texture rather than as a missing feature.

`transparent: true` routes it through the transparent pass, and `blendMode:
"additive"` on top of that makes a light source add to the sky instead of
sitting on it. This is the same feature a translucent water surface needs.

## Textures under a perspective camera

A tiling texture on a large ground plane is seen at a grazing angle, and that
changes which detail survives:

- **Nothing straight and parallel to the direction of travel.** Every such run
  converges on the vanishing point, so a few current bands on a river become a
  fan of rays radiating out of the horizon. Narrowing them and tiling more
  often only multiplies the rays. Short, scattered, direction-free detail
  minifies into an even shimmer instead.
- **`textureFilter: "linear"`** for a floor — `"nearest"` opts out of mipmaps
  and anisotropy, and detail aliases into a wash exactly where the camera looks
  most.

## Ground must outlast the props standing on it

Scenery scattered up a slope is placed by its own rule, and terrain is built by
another. When the planting reaches further than the mesh does, a low camera
sees trees standing over open sky at the corners of the frame. Build the ground
wider than the widest thing planted on it — past the profile's clamp it is a
flat plateau, so the extra columns cost two triangles and no silhouette.

Recycling has the same trap in Z: an endless runner that recycles tiles a fixed
distance behind the *player* forgets that the camera trails further back still,
and the bottom of the frame falls off the world.

## Sprite3d and billboards

`Sprite3d` is the 2.5D workhorse: a flat sprite living at a real depth, with
`billboard` controlling how it faces the camera.

| `billboard` | behaviour |
|---|---|
| `false` (default) / `"none"` | no rotation — a flat plane in the world |
| `true` / `"cylindrical"` | yaws to face the camera, stays upright (characters, trees) |
| `"spherical"` | always fully faces the camera (particles, impostors) |

`"cylindrical"` is what you want for paper-thin characters in a 2.5D game.
Billboarding needs a `Camera3d` drawing the frame; under a 2D camera the quad
renders fixed-orientation. **Any other string falls through to the spherical
branch**, so a guessed value like `"upright"` silently gives you spherical.

A billboard takes its **orientation** from the camera, so `rotate()` has no
effect on one: a card already turned to face the camera has no free rotation
left to give. Everything that is not an orientation still applies, `scale()`
and `meshScale` included, so animating the size of a shockwave or a pickup is
the ordinary call and the cull bounds grow with it:

```js
const wave = new Sprite3d(x, y, { image: "ring", width: 64, height: 64,
                                  billboard: "spherical", transparent: true });
wave.scale(1 + 3 * t);          // grows; `scale` accumulates, so drive it
                                 // from the authored size, not per frame
```

For an in-plane rotation, a bolt streak or an exhaust, use `billboard: false`
and orient the quad yourself.

## Lighting

`Light3d` takes **one argument — the options object** (it has no `x, y, z`
pair; a light carries its own `position`). Types are `"directional"` (the
default), `"ambient"`, `"point"` and `"spot"`.

```js
world.addChild(new Light3d({ type: "directional", direction: [0.3, 1, 0.2] }));
world.addChild(new Light3d({ type: "ambient", intensity: 0.3 }));
// a Vector3d w

… truncated, read the full file on GitHub