
import { supabase } from './supabase'

const BUCKET_NAME = 'complaint-images'
const MAX_FILE_SIZE = 5 * 1024 * 1024

const ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

export function validateComplaintImage(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return 'Only JPG, PNG and WEBP images are allowed.'
  }

  if (file.size > MAX_FILE_SIZE) {
    return 'Image size must be 5 MB or less.'
  }

  return null
}

export async function uploadComplaintImage(
  file: File,
  userId: string,
  trackingId: string,
): Promise<string> {
  const validationError = validateComplaintImage(file)

  if (validationError) {
    throw new Error(validationError)
  }

  const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg'
  const safeTrackingId = trackingId.replace(/[^a-zA-Z0-9-_]/g, '')
  const filePath = `${userId}/${safeTrackingId}/${crypto.randomUUID()}.${extension}`

  const { error: uploadError } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type,
    })

  if (uploadError) {
    throw uploadError
  }

  return filePath
}

export async function getComplaintImageUrl(
  filePath: string,
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET_NAME)
    .createSignedUrl(filePath, 60 * 10)

  if (error) {
    throw error
  }

  return data.signedUrl
}
