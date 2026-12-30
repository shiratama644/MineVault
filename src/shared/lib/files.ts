export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = accept
    input.multiple = multiple
    input.style.display = "none"
    document.body.appendChild(input)
    input.onchange = () => {
      resolve([...(input.files ?? [])])
      input.remove()
    }
    input.addEventListener("cancel", () => {
      resolve([])
      input.remove()
    })
    input.click()
  })
}
