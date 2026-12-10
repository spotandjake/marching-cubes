import { Vector3 } from "three";
import type { Chunk } from "./world";
// Table Source: https://paulbourke.net/geometry/polygonise/
import edgeTable from "./edgeTable.json";
import triTable from "./triTable.json";

// TODO: Remove this type
/** A triangle defined by three 3D points */
type Triangle = [Vector3, Vector3, Vector3];

// TODO: Remove this type
/** A grid cell defines an equally spaced 3D volume with a scalar field at each corner (cube). */
type GridCell = {
  /** The eight points representing the corners of the grid cell */
  p: [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3];
  /** The eight values representing the scalar field at each corner of the grid cell */
  val: [number, number, number, number, number, number, number, number];
};

export class MarchingCubes {
  /**
   * Linearly interpolate the position where an isosurface cuts an edge between two vertices,
   * each with their own scalar value.
   *
   * @param isolevel The isolevel to use for the isosurface
   * @param p1 The first vertex of the edge
   * @param p2 The second vertex of the edge
   * @param valp1 The scalar value at the first vertex
   * @param valp2 The scalar value at the second vertex
   * @returns The interpolated position where the isosurface cuts the edge
   *
   * Algorithm from: https://paulbourke.net/geometry/polygonise/
   */
  private static inerpolateVertex(
    isolevel: number,
    p1: Vector3,
    p2: Vector3,
    valp1: number,
    valp2: number,
  ): Vector3 {
    let start = p1;
    let end = p2;
    let startValue = valp1;
    let endValue = valp2;

    const p1ComesAfterP2 =
      p1.x > p2.x ||
      (p1.x === p2.x && p1.y > p2.y) ||
      (p1.x === p2.x && p1.y === p2.y && p1.z > p2.z);

    if (p1ComesAfterP2) {
      start = p2;
      end = p1;
      startValue = valp2;
      endValue = valp1;
    }

    const valueDelta = endValue - startValue;
    if (Math.abs(valueDelta) <= 0.00001) {
      return start.clone();
    }

    const t = (isolevel - startValue) / valueDelta;
    return start.clone().lerp(end, t);
  }

  /**
   * Given a grid cell and an isolevel, calculate the triangular facets required to represent
   * the isosurface through the cell.
   *
   * @param grid The grid cell to polygonise
   * @param isolevel The isolevel to use for the isosurface
   * @returns The triangles representing the isosurface through the grid cell, at maximum 5 triangles (15 vertices) per grid cell, 0 if the grid cell is entirely inside or outside of the isosurface
   */
  private static polygonise = (
    grid: GridCell,
    isolevel: number,
  ): Triangle[] => {
    // TODO: Figure out if the length is equivalent to the number of triangles generated, or if it is always 5.

    // Determine the index into the edge table which tells us which vertices are inside of the surface
    let cubeIndex = 0;
    if (grid.val[0] < isolevel) cubeIndex |= 1;
    if (grid.val[1] < isolevel) cubeIndex |= 2;
    if (grid.val[2] < isolevel) cubeIndex |= 4;
    if (grid.val[3] < isolevel) cubeIndex |= 8;
    if (grid.val[4] < isolevel) cubeIndex |= 16;
    if (grid.val[5] < isolevel) cubeIndex |= 32;
    if (grid.val[6] < isolevel) cubeIndex |= 64;
    if (grid.val[7] < isolevel) cubeIndex |= 128;

    // Check if the cube is entirely "inside" or "outside" of the surface
    if (edgeTable[cubeIndex] === 0) return [];

    // Find the vertices where the surface intersects the cube
    // TODO: Refactor this part
    let verlist: Vector3[] = new Array(12);
    if (edgeTable[cubeIndex] & 1)
      verlist[0] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[0],
        grid.p[1],
        grid.val[0],
        grid.val[1],
      );
    if (edgeTable[cubeIndex] & 2)
      verlist[1] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[1],
        grid.p[2],
        grid.val[1],
        grid.val[2],
      );
    if (edgeTable[cubeIndex] & 4)
      verlist[2] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[2],
        grid.p[3],
        grid.val[2],
        grid.val[3],
      );
    if (edgeTable[cubeIndex] & 8)
      verlist[3] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[3],
        grid.p[0],
        grid.val[3],
        grid.val[0],
      );
    if (edgeTable[cubeIndex] & 16)
      verlist[4] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[4],
        grid.p[5],
        grid.val[4],
        grid.val[5],
      );
    if (edgeTable[cubeIndex] & 32)
      verlist[5] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[5],
        grid.p[6],
        grid.val[5],
        grid.val[6],
      );
    if (edgeTable[cubeIndex] & 64)
      verlist[6] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[6],
        grid.p[7],
        grid.val[6],
        grid.val[7],
      );
    if (edgeTable[cubeIndex] & 128)
      verlist[7] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[7],
        grid.p[4],
        grid.val[7],
        grid.val[4],
      );
    if (edgeTable[cubeIndex] & 256)
      verlist[8] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[0],
        grid.p[4],
        grid.val[0],
        grid.val[4],
      );
    if (edgeTable[cubeIndex] & 512)
      verlist[9] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[1],
        grid.p[5],
        grid.val[1],
        grid.val[5],
      );
    if (edgeTable[cubeIndex] & 1024)
      verlist[10] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[2],
        grid.p[6],
        grid.val[2],
        grid.val[6],
      );
    if (edgeTable[cubeIndex] & 2048)
      verlist[11] = MarchingCubes.inerpolateVertex(
        isolevel,
        grid.p[3],
        grid.p[7],
        grid.val[3],
        grid.val[7],
      );

    // Create the triangle
    const triangles: Triangle[] = [];
    for (let i = 0; triTable[cubeIndex][i] != -1; i += 3) {
      triangles.push([
        verlist[triTable[cubeIndex][i]],
        verlist[triTable[cubeIndex][i + 1]],
        verlist[triTable[cubeIndex][i + 2]],
      ]);
    }

    return triangles;
  };

  public static marchChunk(chunk: Chunk): Triangle[] {
    const data = chunk.getData();
    // March our grid cell through the world polygonising each cell
    const triangles: Triangle[] = [];
    for (let x = 0; x < chunk.size - 1; x++) {
      for (let y = 0; y < chunk.size - 1; y++) {
        for (let z = 0; z < chunk.size - 1; z++) {
          const cell: GridCell = {
            p: [
              new Vector3(x, y, z),
              new Vector3(x + 1, y, z),
              new Vector3(x + 1, y + 1, z),
              new Vector3(x, y + 1, z),
              new Vector3(x, y, z + 1),
              new Vector3(x + 1, y, z + 1),
              new Vector3(x + 1, y + 1, z + 1),
              new Vector3(x, y + 1, z + 1),
            ],
            val: [
              data[x * chunk.size * chunk.size + y * chunk.size + z],
              data[(x + 1) * chunk.size * chunk.size + y * chunk.size + z],
              data[
                (x + 1) * chunk.size * chunk.size + (y + 1) * chunk.size + z
              ],
              data[x * chunk.size * chunk.size + (y + 1) * chunk.size + z],
              data[x * chunk.size * chunk.size + y * chunk.size + (z + 1)],
              data[
                (x + 1) * chunk.size * chunk.size + y * chunk.size + (z + 1)
              ],
              data[
                (x + 1) * chunk.size * chunk.size +
                  (y + 1) * chunk.size +
                  (z + 1)
              ],
              data[
                x * chunk.size * chunk.size + (y + 1) * chunk.size + (z + 1)
              ],
            ],
          };
          const cellTriangles = MarchingCubes.polygonise(cell, 0);
          triangles.push(...cellTriangles);
        }
      }
    }
    return triangles;
  }

  public static getChunkGeometry(chunk: Chunk): Float32Array {
    const triangles = MarchingCubes.marchChunk(chunk);
    const positions = new Float32Array(triangles.length * 9);

    // Fill the positions array with the triangle vertices
    let offset = 0;
    for (const triangle of triangles) {
      for (const vertex of triangle) {
        positions[offset++] = vertex.x;
        positions[offset++] = vertex.y;
        positions[offset++] = vertex.z;
      }
    }

    return positions;
  }
}
