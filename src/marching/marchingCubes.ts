/**
 * This is a basic implementation of the marching cubes algorthm in TypeScript.
 *
 * This is not the most optimized implementation for extreme performance or memory usage, but it is a good starting point for
 * understanding the algorithm itself.
 *
 * The code is modelled after the implementation in C by Paul Bourke, which can be found
 * here: https://paulbourke.net/geometry/polygonise/
 *
 * The edge table and triangle table used in this implementation are derived from the same source.
 */
import { Vector3 } from "three";
import edgeTable from "./edgeTable.json";
import triTable from "./triTable.json";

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
 */
const interpolateVertex = (
  isolevel: number,
  p1: [number, number, number],
  p2: [number, number, number],
  valp1: number,
  valp2: number,
): [number, number, number] => {
  let start = p1;
  let end = p2;
  let startValue = valp1;
  let endValue = valp2;

  const p1ComesAfterP2 =
    p1[0] > p2[0] ||
    (p1[0] === p2[0] && p1[1] > p2[1]) ||
    (p1[0] === p2[0] && p1[1] === p2[1] && p1[2] > p2[2]);

  if (p1ComesAfterP2) {
    start = p2;
    end = p1;
    startValue = valp2;
    endValue = valp1;
  }

  const valueDelta = endValue - startValue;
  if (Math.abs(valueDelta) <= 0.00001) {
    return start;
  }

  const t = (isolevel - startValue) / valueDelta;
  return [
    start[0] + (end[0] - start[0]) * t,
    start[1] + (end[1] - start[1]) * t,
    start[2] + (end[2] - start[2]) * t,
  ];
}

/**
 * Takes a scalar field and a size, and returns a mesh representing the
 * isosurface of the scalar field using the marching cubes algorithm.
 *
 * The algorithm is rather simple and can be summarized as follows:
 * 1. Iterate through each cell in the scalar field. (Scalar field is a 3D grid of values of size * size * size)
 * 2. For each grid cell which is a cube defined by 8 points, determine which edges of the cube are intersected by the isosurface.
 * 3. For each intersected edge, calculate the intersection point using linear interpolation.
 * 4. Use the edge table and triangle table to determine how to connect the intersection points to form triangles.
 * 5. Return the mesh representing the isosurface.
 *
 * @param scalarField A 3D grid of scalar values representing the scalar field. The values are stored in a 1D array in row-major order.
 * @param size The dimension of the scalar field. The scalar field is assumed to be a cube of size * size * size.
 * @param isolevel The isolevel to use for the isosurface. The isosurface will be generated at this value. (This defines the threshold for what is considered "inside" or "outside" the surface, or the difference between a "solid" and "empty" space.)
 * @returns A mesh representing the isosurface of the scalar field.
 */
export const mesh = (
  scalarField: Float32Array,
  size: number,
  isolevel: number,
): Float32Array => {
  // Iterate through the scalar field
  const triangles: number[] = [];
  for (let x = 0; x < size - 1; x++) {
    for (let y = 0; y < size - 1; y++) {
      for (let z = 0; z < size - 1; z++) {
        // Create our 8 points for the cube
        const p0 = [x, y, z] as [number, number, number];
        const p1 = [x + 1, y, z] as [number, number, number];
        const p2 = [x + 1, y + 1, z] as [number, number, number];
        const p3 = [x, y + 1, z] as [number, number, number];
        const p4 = [x, y, z + 1] as [number, number, number];
        const p5 = [x + 1, y, z + 1] as [number, number, number];
        const p6 = [x + 1, y + 1, z + 1] as [number, number, number];
        const p7 = [x, y + 1, z + 1] as [number, number, number];
        // Extract the scalar values for the 8 points
        // TODO: Are we able to re-use the scalar values from the previous iteration????
        const val0 = scalarField[x * size * size + y * size + z];
        const val1 = scalarField[(x + 1) * size * size + y * size + z];
        const val2 = scalarField[(x + 1) * size * size + (y + 1) * size + z];
        const val3 = scalarField[x * size * size + (y + 1) * size + z];
        const val4 = scalarField[x * size * size + y * size + (z + 1)];
        const val5 = scalarField[(x + 1) * size * size + y * size + (z + 1)];
        const val6 =
          scalarField[(x + 1) * size * size + (y + 1) * size + (z + 1)];
        const val7 = scalarField[x * size * size + (y + 1) * size + (z + 1)];

        // Determine the index into the edge table which tells us which vertices are inside of the surface
        // TODO: Give a better description of this mapping
        let cubeIndex = 0;
        if (val0 < isolevel) cubeIndex |= 1;
        if (val1 < isolevel) cubeIndex |= 2;
        if (val2 < isolevel) cubeIndex |= 4;
        if (val3 < isolevel) cubeIndex |= 8;
        if (val4 < isolevel) cubeIndex |= 16;
        if (val5 < isolevel) cubeIndex |= 32;
        if (val6 < isolevel) cubeIndex |= 64;
        if (val7 < isolevel) cubeIndex |= 128;

        // Get the edge table entry for this cube configuration
        const edgeTableEntry = edgeTable[cubeIndex];

        // Check if the cube is entirely "inside" or "outside" of the surface
        if (edgeTableEntry === 0) continue;

        // Find the vertices where the surface intersects the cube
        // TODO: Get a better understanding of this part of the algorithm and how to optimize it.
        // TODO: Avoid this allocation
        let vertexList: [number, number, number][] = new Array(12);
        if (edgeTableEntry & 1) vertexList[0] = interpolateVertex(isolevel, p0, p1, val0, val1);
        if (edgeTableEntry & 2) vertexList[1] = interpolateVertex(isolevel, p1, p2, val1, val2);
        if (edgeTableEntry & 4) vertexList[2] = interpolateVertex(isolevel, p2, p3, val2, val3);
        if (edgeTableEntry & 8) vertexList[3] = interpolateVertex(isolevel, p3, p0, val3, val0);
        if (edgeTableEntry & 16) vertexList[4] = interpolateVertex(isolevel, p4, p5, val4, val5);
        if (edgeTableEntry & 32) vertexList[5] = interpolateVertex(isolevel, p5, p6, val5, val6);
        if (edgeTableEntry & 64) vertexList[6] = interpolateVertex(isolevel, p6, p7, val6, val7);
        if (edgeTableEntry & 128)
          vertexList[7] = interpolateVertex(isolevel, p7, p4, val7, val4);
        if (edgeTableEntry & 256)
          vertexList[8] = interpolateVertex(isolevel, p0, p4, val0, val4);
        if (edgeTableEntry & 512)
          vertexList[9] = interpolateVertex(isolevel, p1, p5, val1, val5);
        if (edgeTableEntry & 1024)
          vertexList[10] = interpolateVertex(isolevel, p2, p6, val2, val6);
        if (edgeTableEntry & 2048)
          vertexList[11] = interpolateVertex(isolevel, p3, p7, val3, val7);

        // Create the triangle
        // TODO: Fully understand this part
        // TODO: Simplify this part
        for (let i = 0; triTable[cubeIndex][i] != -1; i += 3) {
          const vertex0 = vertexList[triTable[cubeIndex][i]];
          const vertex1 = vertexList[triTable[cubeIndex][i + 1]];
          const vertex2 = vertexList[triTable[cubeIndex][i + 2]];
          triangles.push(
            // Triangle vertex 0
            vertex0[0], vertex0[1], vertex0[2],
            // Triangle vertex 1
            vertex1[0], vertex1[1], vertex1[2],
            // Triangle vertex 2
            vertex2[0], vertex2[1], vertex2[2],
          );
        }
      }
    }
  }
  // Pack our dynamic buffer of triangles into a single Float32Array for rendering
  const positionBuffer = new Float32Array(triangles.length);
  positionBuffer.set(triangles);

  return positionBuffer;
};