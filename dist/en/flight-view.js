import * as THREE from '../vendor/three.module.js';
import { width, height, ships } from './rules.mjs';

export function createFlightView(field, sprites) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
  renderer.setSize(width, height, false);
  renderer.domElement.className = 'flight-layer';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  field.before(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    renderer.domElement.hidden = true;
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    renderer.domElement.hidden = false;
  });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(47, width / height, 1, 1500);
  const distance = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  camera.position.z = distance;
  const plane = new THREE.PlaneGeometry(1, 1);
  const materials = sprites.map(image => {
    const texture = new THREE.CanvasTexture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.LinearFilter;
    return new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: .08, depthWrite: false });
  });
  const fighter = new THREE.Mesh(plane, materials[0]);
  scene.add(fighter);
  const fleet = new Map();
  function place(mesh, entity, size) {
    const z = entity.z ?? 30;
    const scale = (distance - z) / distance;
    mesh.position.set((entity.x - width / 2) * scale, (height / 2 - entity.y) * scale, z);
    mesh.scale.set(size, size, 1);
    mesh.rotation.set(entity.kind ? .02 : -.12, entity.bank * .7, -entity.bank * .23);
  }
  return {
    draw(player, enemies, visible) {
      if (renderer.domElement.hidden) return false;
      fighter.visible = visible;
      place(fighter, player, ships[0].size);
      for (const [enemy, mesh] of fleet) {
        if (!enemies.includes(enemy)) {
          scene.remove(mesh);
          fleet.delete(enemy);
        }
      }
      for (const enemy of enemies) {
        let mesh = fleet.get(enemy);
        if (!mesh) {
          mesh = new THREE.Mesh(plane, materials[enemy.kind]);
          fleet.set(enemy, mesh);
          scene.add(mesh);
        }
        place(mesh, enemy, ships[enemy.kind].size);
      }
      renderer.render(scene, camera);
      return true;
    },
  };
}
