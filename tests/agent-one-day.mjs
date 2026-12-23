// The conformance reads doorplate.workspace.read before and after a refused call and wants the same answer.
// That answer names today, and the installation it uses has no time zone, so its day ends at midnight UTC.
// A phase that would run into midnight starts after it. Nothing is left out of what is compared.
const day = 86_400_000, longestPhase = 90_000

export default async function oneDay() {
  const left = day - Date.now() % day
  if (left < longestPhase) await new Promise(resolve => setTimeout(resolve, left + 1000))
  return {}
}
