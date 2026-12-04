// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 CAD prohlížeč contributors

import type { LoadErrorCode } from '../core/errors';
import type { SceneData } from '../core/scene/types';

export type WorkerRequest = {
  type: 'load';
  id: number;
  bytes: ArrayBuffer;
  fileName: string;
  fontUrl: string;
};

export type LoadStage = 'read' | 'convert' | 'parse' | 'build' | 'render';

export type WorkerResponse =
  | { type: 'progress'; id: number; stage: LoadStage; fraction: number }
  | { type: 'result'; id: number; scene: SceneData }
  | { type: 'error'; id: number; code: LoadErrorCode; detail?: string };
