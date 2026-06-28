export type ToolType = "blob" | "stroke" | "wiper" | "signature";

export type MaskType = "none" | "circle" | "oval" | "square";

export type Point = {
  x: number;
  y: number;
};

export type PaintProject = {
  id: string;
  width: number;
  height: number;
  background: string;
  maskType: MaskType;
  marks: PaintMark[];
  smears: SmearTrail[];
  signature?: Signature;
  createdAt: number;
  updatedAt: number;
};

export type PaintMark = {
  id: string;
  type: "blob" | "strokeStamp";
  x: number;
  y: number;
  color: string;
  size: number;
  opacity: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  textureIndex: number;
  smeared?: boolean;
};

export type SmearTrail = {
  id: string;
  sourceMarkId: string;
  color: string;
  points: Point[];
  width: number;
  startWidth?: number;
  endWidth?: number;
  mode?: "ribbon" | "sheet";
  bounds?: { x: number; y: number; width: number; height: number };
  waveTop?: boolean;
  opacity: number;
  textureSeed: number;
};

export type Signature = {
  text: string;
  x: number;
  y: number;
  size: number;
  color: string;
  opacity: number;
  rotation: number;
};

export type EditorAction =
  | { type: "ADD_MARKS"; marks: PaintMark[] }
  | { type: "ADD_SMEARS"; smears: SmearTrail[]; affectedMarkIds: string[] }
  | { type: "UPDATE_SIGNATURE"; previous?: Signature; next?: Signature }
  | { type: "CLEAR_CANVAS"; previousProject: PaintProject };
