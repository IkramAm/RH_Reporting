import { inspectFiles } from './reporting-parser'

const workerScope = self as unknown as { onmessage: ((event: MessageEvent<File[]>) => void) | null; postMessage: (message: unknown, transfer?: Transferable[]) => void }

workerScope.onmessage = async event => {
  try {
    const sheets = await inspectFiles(event.data, progress => workerScope.postMessage({ type: 'progress', progress }))
    workerScope.postMessage({ type: 'done', sheets })
  } catch (error) {
    workerScope.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Lecture impossible.' })
  }
}

export {}
