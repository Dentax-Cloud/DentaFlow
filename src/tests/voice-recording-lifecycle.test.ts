/**
 * Voice recording retention cleanup (§5.4) — the worker job that deletes raw
 * audio ~48h after creation. Nothing here ever touches the transcript; only
 * audioUrl/audioDeletedAt are written.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockFindMany = vi.hoisted(() => vi.fn());
const mockUpdate = vi.hoisted(() => vi.fn());
const mockDeleteFiles = vi.hoisted(() => vi.fn());
const mockGetUTApi = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  db: {
    clinicalVoiceRecording: {
      findMany: (...a: unknown[]) => mockFindMany(...a),
      update: (...a: unknown[]) => mockUpdate(...a),
    },
  },
}));

vi.mock("@/lib/uploadthing-server", () => ({
  getUTApi: (...a: unknown[]) => mockGetUTApi(...a),
}));

import { deleteExpiredVoiceRecordingAudio } from "@/lib/clinical/voice-recording-lifecycle";

describe("deleteExpiredVoiceRecordingAudio", () => {
  beforeEach(() => {
    mockFindMany.mockReset();
    mockUpdate.mockReset();
    mockDeleteFiles.mockReset();
    mockGetUTApi.mockReset();
    mockGetUTApi.mockResolvedValue({ deleteFiles: mockDeleteFiles });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("does nothing and makes no UploadThing call when nothing has expired", async () => {
    mockFindMany.mockResolvedValue([]);

    const result = await deleteExpiredVoiceRecordingAudio();

    expect(result).toEqual({ checked: 0, deleted: 0, failed: 0 });
    expect(mockGetUTApi).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("only selects rows past expiresAt with audio not yet deleted (query itself excludes the rest)", async () => {
    mockFindMany.mockResolvedValue([]);
    await deleteExpiredVoiceRecordingAudio();

    expect(mockFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          expiresAt: { lte: expect.any(Date) },
          audioDeletedAt: null,
          audioUrl: { not: null },
        }),
      }),
    );
  });

  it("deletes the UploadThing file by key and clears audioUrl, keeping the transcript untouched", async () => {
    mockFindMany.mockResolvedValue([
      { id: "rec_1", audioUrl: "https://uploadthing.example.com/f/abc123xyz" },
    ]);
    mockDeleteFiles.mockResolvedValue(undefined);
    mockUpdate.mockResolvedValue({});

    const result = await deleteExpiredVoiceRecordingAudio();

    expect(result).toEqual({ checked: 1, deleted: 1, failed: 0 });
    expect(mockDeleteFiles).toHaveBeenCalledWith("abc123xyz");
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "rec_1" },
      data: { audioUrl: null, audioDeletedAt: expect.any(Date) },
    });
    // Never touches `transcript` -- the whole point of this job is that the
    // transcript survives past the audio retention window.
    const updateArgs = mockUpdate.mock.calls[0][0];
    expect(updateArgs.data).not.toHaveProperty("transcript");
  });

  it("counts a failure and continues when UploadThing deletion throws, without crashing the job", async () => {
    mockFindMany.mockResolvedValue([
      { id: "rec_1", audioUrl: "https://uploadthing.example.com/f/bad" },
      { id: "rec_2", audioUrl: "https://uploadthing.example.com/f/good" },
    ]);
    mockDeleteFiles.mockRejectedValueOnce(new Error("UploadThing API error")).mockResolvedValueOnce(undefined);
    mockUpdate.mockResolvedValue({});

    const result = await deleteExpiredVoiceRecordingAudio();

    expect(result).toEqual({ checked: 2, deleted: 1, failed: 1 });
    // Only the successful one gets its row updated.
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "rec_2" },
      data: { audioUrl: null, audioDeletedAt: expect.any(Date) },
    });
  });
});
