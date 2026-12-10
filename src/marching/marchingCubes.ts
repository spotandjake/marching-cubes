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
import edgeTable from "./edgeTable.json";
import triTable from "./triTable.json";

/** Writes the interpolated position for an edge whose start is on its lower axis coordinate. */
/**
 * Interpolates the position of a vertex along an edge of a cube based on the scalar values at the edge's endpoints
 * and the specified isolevel.
 * 
 * The interpolation is performed using linear interpolation, and the result is stored in the provided vertices array at 
 * the specified offset.
 * 
 * @param vertices The array to store the interpolated vertex positions.
 * @param offset The index in the vertices array where the interpolated position should be stored.
 * @param isolevel The isolevel to use for the interpolation.
 * @param x The x-coordinate of the edge's start point.
 * @param y The y-coordinate of the edge's start point.
 * @param z The z-coordinate of the edge's start point.
 * @param startValue The scalar value at the edge's start point.
 * @param endValue The scalar value at the edge's end point.
 * @param axis The axis along which the edge is oriented.
 */
const interpolateVertex = (
  vertices: Float32Array,
  offset: number,
  isolevel: number,
  x: number,
  y: number,
  z: number,
  startValue: number,
  endValue: number,
  axis: 0 | 1 | 2,
): void => {
  // Compute the difference between the start and end values, and use it to calculate the interpolation factor t.
  const valueDelta = endValue - startValue;
  // If the difference is very small (close to zero), we set t to 0 to avoid division by zero. 
  // Otherwise, we calculate t as the ratio of the difference between the isolevel and the start value to the value delta.
  const t =
    Math.abs(valueDelta) <= 0.00001 ? 0 : (isolevel - startValue) / valueDelta;
  // Write the interpolated position to the vertices array at the specified offset. The position is calculated based on the
  // provided coordinates (x, y, z) and the interpolation factor t along the specified axis.
  vertices[offset] = x + (axis === 0 ? t : 0);
  vertices[offset + 1] = y + (axis === 1 ? t : 0);
  vertices[offset + 2] = z + (axis === 2 ? t : 0);
};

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
  /**
   * NOTE: This is part of the hot loop during rendering, so we want to avoid any unnecessary allocations or computations here. 
   * We want to keep this as fast as possible.
   * 
   * Profiling was done on this function to optimize it to ensure that we can maintain 60fps in the average case with a 
   * render distance of 4, however this should really be optimized further and ran on the gpu.
   * 
   * This function is insanely well optimized so it can be a little hard to read, I give a better description of the raw marching cubes 
   * algorithm in the README, and the reference source can be used for more details.
   * 
   * The pointer math to avoid allocations and raw passing of vertices just adds a lot of extra noise,
   * along with some of the caching of values to avoid redundant lookups, but it is all done for performance reasons.
   * 
   * The main thing to understand is that we are iterating through each cell in the scalar field, and for each cell, we are determining
   * which edges are intersected by the isosurface, and then generating the corresponding triangles.
   */

  // Instead of using a dynamic array, it's cheaper to preallocate a large enough buffer to hold the maximum number of vertices we could 
  // possibly generate.
  const cellCount = (size - 1) ** 3;
  let positionBuffer = new Float32Array(
    // The maximum number of triangles we can generate is 5 per cell, and each triangle has 3 vertices, and each vertex has 3 coordinates (x, y, z).
    // NOTE: This is a very loose upper bound, and we will likely not use all of this space, but it is better to overallocate than to reallocate during the hot loop. (This should be tuned with a buffer making up the slack) (but js doesn't have calloc)
    cellCount * 5 * 3 * 3,
  );
  let positionCount = 0;
  const vertexList = new Float32Array(36); // At max we may need to store 12 vertices, and each vertex has 3 coordinates (x, y, z).
  const xStride = size * size;
  // Iterate the scalar field, treating each cell as a cube defined by 8 points. 
  // For each cell, we determine which edges are intersected by the isosurface and generate the corresponding triangles.
  for (let x = 0; x < size - 1; x++) {
    const xBase = x * xStride;
    for (let y = 0; y < size - 1; y++) {
      const rowBase = xBase + y * size;
      // Because we are iterating in a row-major order, we can keep track of the previous row's values to avoid redundant lookups.
      let val0 = scalarField[rowBase];
      let val1 = scalarField[rowBase + xStride];
      let val2 = scalarField[rowBase + xStride + size];
      let val3 = scalarField[rowBase + size];
      for (let z = 0; z < size - 1; z++) {
        // We still need to look up the values for the next row, but we can reuse the previous row's values for the current cell.
        const index = rowBase + z;
        const val4 = scalarField[index + 1];
        const val5 = scalarField[index + xStride + 1];
        const val6 = scalarField[index + xStride + size + 1];
        const val7 = scalarField[index + size + 1];

        // Determine the index into the edge table which tells us which vertices are inside of the surface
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
        if (edgeTableEntry === 0) {
          // Still need to update the previous row's values for the next iteration, so we set them here.
          val0 = val4;
          val1 = val5;
          val2 = val6;
          val3 = val7;
          continue;
        }

        // Find the vertices where the surface intersects the cube
        // This looks complicated but it's a pretty simple predefined mapping of the cube's edges to the vertices that need to be interpolated.
        if (edgeTableEntry & 1)
          interpolateVertex(vertexList, 0, isolevel, x, y, z, val0, val1, 0);
        if (edgeTableEntry & 2)
          interpolateVertex(
            vertexList,
            3,
            isolevel,
            x + 1,
            y,
            z,
            val1,
            val2,
            1,
          );
        if (edgeTableEntry & 4)
          interpolateVertex(
            vertexList,
            6,
            isolevel,
            x,
            y + 1,
            z,
            val3,
            val2,
            0,
          );
        if (edgeTableEntry & 8)
          interpolateVertex(vertexList, 9, isolevel, x, y, z, val0, val3, 1);
        if (edgeTableEntry & 16)
          interpolateVertex(
            vertexList,
            12,
            isolevel,
            x,
            y,
            z + 1,
            val4,
            val5,
            0,
          );
        if (edgeTableEntry & 32)
          interpolateVertex(
            vertexList,
            15,
            isolevel,
            x + 1,
            y,
            z + 1,
            val5,
            val6,
            1,
          );
        if (edgeTableEntry & 64)
          interpolateVertex(
            vertexList,
            18,
            isolevel,
            x,
            y + 1,
            z + 1,
            val7,
            val6,
            0,
          );
        if (edgeTableEntry & 128)
          interpolateVertex(
            vertexList,
            21,
            isolevel,
            x,
            y,
            z + 1,
            val4,
            val7,
            1,
          );
        if (edgeTableEntry & 256)
          interpolateVertex(vertexList, 24, isolevel, x, y, z, val0, val4, 2);
        if (edgeTableEntry & 512)
          interpolateVertex(
            vertexList,
            27,
            isolevel,
            x + 1,
            y,
            z,
            val1,
            val5,
            2,
          );
        if (edgeTableEntry & 1024)
          interpolateVertex(
            vertexList,
            30,
            isolevel,
            x + 1,
            y + 1,
            z,
            val2,
            val6,
            2,
          );
        if (edgeTableEntry & 2048)
          interpolateVertex(
            vertexList,
            33,
            isolevel,
            x,
            y + 1,
            z,
            val3,
            val7,
            2,
          );

        // Create the triangles for this cube configuration
        const triangleEdges = triTable[cubeIndex];
        let triangleEnd = 0;
        while (triangleEdges[triangleEnd] !== -1) triangleEnd += 3;
        const requiredCapacity = positionCount + triangleEnd * 3;
        if (requiredCapacity > positionBuffer.length) {
          const nextBuffer = new Float32Array(
            Math.max(requiredCapacity, positionBuffer.length * 2),
          );
          nextBuffer.set(positionBuffer.subarray(0, positionCount));
          positionBuffer = nextBuffer;
        }

        // Write the triangle vertices to the position buffer
        for (let i = 0; i < triangleEnd; i += 3) {
          const vertex0 = triangleEdges[i] * 3;
          const vertex1 = triangleEdges[i + 1] * 3;
          const vertex2 = triangleEdges[i + 2] * 3;
          positionBuffer[positionCount++] = vertexList[vertex0];
          positionBuffer[positionCount++] = vertexList[vertex0 + 1];
          positionBuffer[positionCount++] = vertexList[vertex0 + 2];
          positionBuffer[positionCount++] = vertexList[vertex1];
          positionBuffer[positionCount++] = vertexList[vertex1 + 1];
          positionBuffer[positionCount++] = vertexList[vertex1 + 2];
          positionBuffer[positionCount++] = vertexList[vertex2];
          positionBuffer[positionCount++] = vertexList[vertex2 + 1];
          positionBuffer[positionCount++] = vertexList[vertex2 + 2];
        }

        // Cache the current row's values for the next iteration, so we don't have to look them up again.
        val0 = val4;
        val1 = val5;
        val2 = val6;
        val3 = val7;
      }
    }
  }

  // Shrink the position buffer to the actual number of vertices generated and return it. 
  // This avoids returning a large buffer with unused space.
  // And avoids us passing more data to the gpu than we need to.
  return positionBuffer.slice(0, positionCount);
};
