import { expect, it } from 'vitest';
import { buildingFaces } from './building-faces';
import type { Building } from './model';

it('numbers exterior and courtyard walls and preserves section heights', () => {
  const b:Building={id:'b',name:'Block',height:10,footprint:[[0,0],[1,0],[1,1]],sections:[{id:'section',name:'Wing',height:7,floorCount:2,geometry:{type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,0]],[[.2,.2],[.3,.2],[.3,.3],[.2,.2]]]}}]};
  const faces=buildingFaces(b);
  expect(faces).toHaveLength(6);
  expect(faces[0]).toMatchObject({id:'section:0:0:0',height:7});
  expect(faces[3]).toMatchObject({id:'section:0:1:0',height:7});
});
