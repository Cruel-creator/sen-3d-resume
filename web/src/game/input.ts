// Shared driving input, written by keyboard and on-screen touch buttons, read every frame by the car.
export const input = { up: false, down: false, left: false, right: false, reset: false }

type Key = keyof typeof input

const MAP: Record<string, Key> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  KeyR: 'reset',
}

export function bindKeyboard(): () => void {
  const onDown = (e: KeyboardEvent) => {
    const k = MAP[e.code]
    if (!k) return
    input[k] = true
    if (e.code.startsWith('Arrow')) e.preventDefault()
  }
  const onUp = (e: KeyboardEvent) => {
    const k = MAP[e.code]
    if (k) input[k] = false
  }
  const onBlur = () => {
    input.up = input.down = input.left = input.right = input.reset = false
  }
  window.addEventListener('keydown', onDown)
  window.addEventListener('keyup', onUp)
  window.addEventListener('blur', onBlur)
  return () => {
    window.removeEventListener('keydown', onDown)
    window.removeEventListener('keyup', onUp)
    window.removeEventListener('blur', onBlur)
  }
}

export function setInput(k: Key, v: boolean) {
  input[k] = v
}
