import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Pose } from './math';

/**
 * The link between two nested worlds.
 *
 * A globe is a sphere in the OUTER world. The INNER world is a full-size place with its own metres,
 * whose dome is the same sphere seen from inside. This class holds the similarity transform
 * (move, rotate, scale) between the two. Rendering the inner world with a camera pushed through this
 * transform gives exactly the picture you would get if a tiny city really stood inside the glass.
 * That is why the dive has no cut: "tiny city, normal camera" and "normal city, tiny camera" are the
 * same image.
 */
export class Portal {
  readonly position = new Vector3();
  readonly orientation = new Quaternion();
  readonly toInner = new Matrix4();
  readonly toOuter = new Matrix4();
  /** inner metres per outer metre */
  scale = 1;

  constructor(
    public outerRadius: number,
    readonly innerCenter: Vector3,
    readonly innerRadius: number,
  ) {
    this.update();
  }

  private readonly invQ = new Quaternion();
  private readonly tmp = new Matrix4();

  update(): void {
    this.scale = this.innerRadius / this.outerRadius;
    this.invQ.copy(this.orientation).invert();
    this.toInner
      .makeTranslation(this.innerCenter)
      .multiply(this.tmp.makeScale(this.scale, this.scale, this.scale))
      .multiply(this.tmp.makeRotationFromQuaternion(this.invQ))
      .multiply(this.tmp.makeTranslation(-this.position.x, -this.position.y, -this.position.z));
    this.toOuter.copy(this.toInner).invert();
  }

  /** Same view, expressed in the inner world's metres. The field of view does not change. */
  poseToInner(p: Pose, out: Pose): Pose {
    out.pos.copy(p.pos).applyMatrix4(this.toInner);
    out.quat.copy(this.invQ).multiply(p.quat);
    out.fov = p.fov;
    return out;
  }

  poseToOuter(p: Pose, out: Pose): Pose {
    out.pos.copy(p.pos).applyMatrix4(this.toOuter);
    out.quat.copy(this.orientation).multiply(p.quat);
    out.fov = p.fov;
    return out;
  }
}
