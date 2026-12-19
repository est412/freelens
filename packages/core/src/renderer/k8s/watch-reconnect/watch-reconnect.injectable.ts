/**
 * Copyright (c) Freelens Authors. All rights reserved.
 * Licensed under MIT License. See LICENSE in root directory for more information.
 */

import { apiKubeInjectionToken } from "@freelensapp/kube-api";
import { getInjectable } from "@ogre-tools/injectable";
import hostedClusterInjectable from "../../cluster-frame-context/hosted-cluster.injectable";
import { createWatchReconnect } from "./create-watch-reconnect";

// Longer than an answer of a working cluster ever takes, shorter than the next
// probe, so that a request lost on the network does not hold up the checks.
const probeTimeout = 5_000;

const watchReconnectInjectable = getInjectable({
  id: "watch-reconnect",
  instantiate: (di) => {
    const hostedCluster = di.inject(hostedClusterInjectable);

    return createWatchReconnect({
      // The same way as the watches, through freelens-proxy, which answers 500
      // itself when it cannot reach the cluster, and 503 while authentication
      // is paused. A 401 or 403 means the API server is up but rejects the
      // credentials: releasing the watches on it would only start a burst of
      // failing watch requests. `/version` is the cheapest request every API
      // server serves.
      probe: async () => {
        const apiKube = di.inject(apiKubeInjectionToken);
        const response = await apiKube.getResponse("/version", undefined, {
          signal: AbortSignal.timeout(probeTimeout),
        });

        // Read to the end, or the timeout aborts the unread body later, and
        // every probe shows up as a failed request. Both bodies are small, and
        // the status already said what the probe asks.
        await response.text().catch(() => {});

        return response.status < 400;
      },
      isPaused: () => hostedCluster?.autoRefreshPaused.get() ?? false,
    });
  },
});

export default watchReconnectInjectable;
