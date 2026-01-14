import { type Reader, writeAll, type Writer } from "jsr:@std/io";

/** A message frame consist of a 1 byte command, a 4 byte length, and the payload.*/
export type Message = {
  cmd: number;
  payload: Uint8Array;
};

/** MessageWriter is a WritableStreamDefaultWriter<Message> that writes messages to a stream. */
export type MessageWriter = WritableStreamDefaultWriter<Message>;

/** MessageReader is a ReadableStream<Message> that reads messages from a stream. */
export type MessageReader = AsyncGenerator<Message, void, unknown>;

/** readAtLeast reads at least `n` bytes from the reader into the buffer. */
async function readAtLeast(reader: Reader, buf: Uint8Array): Promise<number> {
  let offset = 0;
  while (offset < buf.byteLength) {
    const n = await reader.read(buf.subarray(offset));
    if (n === null) throw new Deno.errors.UnexpectedEof();
    offset += n;
  }
  return offset;
}

/** writeMessage writes a message to the writer. */
export function writeMessage(writer: Writer, message: Message): Promise<void> {
  const { cmd, payload } = message;
  const len = payload.length;

  // Create message buffer
  const messageBuf = new Uint8Array(5 + len);

  // Set command byte
  messageBuf[0] = cmd & 0xff;

  // Set length
  const view = new DataView(messageBuf.buffer, messageBuf.byteOffset + 1, 4);
  view.setUint32(0, len, true);

  // Set payload
  messageBuf.set(payload, 5);

  return writeAll(writer, messageBuf);
}

/** createFrameReader creates a ReadableStream that reads frames from a Reader. */
export async function* createFrameReader(reader: Reader) {
  const headerBuf = new Uint8Array(5);
  const headerView = new DataView(headerBuf.buffer);

  let payloadBuf = new Uint8Array(0);

  try {
    while (true) {
      // Read header
      await readAtLeast(reader, headerBuf);

      // Get command and length
      const cmd = headerView.getUint8(0);
      const len = headerView.getUint32(1, true);

      // Ensure payload is large enough
      if (len > payloadBuf.length) {
        payloadBuf = new Uint8Array(len);
      }

      // Read payload
      const payload = payloadBuf.subarray(0, len);
      await readAtLeast(reader, payload);

      // Yield message
      yield { cmd, payload };
    }
  } catch (err) {
    if (err instanceof Deno.errors.UnexpectedEof) {
      return;
    }
    throw err;
  }
}

/** createFrameWriter creates a WritableStream that writes frames to a Writer. */
export function createFrameWriter(writer: Writer): MessageWriter {
  const writeable = new WritableStream<Message>({
    write(frame) {
      return writeMessage(writer, frame);
    },
  });

  return writeable.getWriter();
}
