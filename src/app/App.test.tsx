import { fireEvent, render, screen } from "@testing-library/react";
import { App } from "./App";

describe("App shell navigation and workspace layout", () => {
  it("renders the dashboard shell by default", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "Amigurumi 3D Studio" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your Projects" })).toBeInTheDocument();
    expect(screen.getByText("No projects yet")).toBeInTheDocument();
  });

  it("navigates from dashboard to workspace shell and back", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Open Workspace Shell" }));

    expect(screen.getByRole("heading", { name: "Untitled Amigurumi Project" })).toBeInTheDocument();
    expect(screen.getByLabelText("Parts panel")).toBeInTheDocument();
    expect(screen.getByLabelText("Pattern editor")).toBeInTheDocument();
    expect(screen.getByLabelText("3D preview and appearance")).toBeInTheDocument();
    expect(screen.getByLabelText("Workspace status")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Dashboard" }));

    expect(screen.getByRole("heading", { name: "Your Projects" })).toBeInTheDocument();
  });

  it("switches between Puzzle Editor and Text Editor tabs in workspace", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Create New Project" }));

    const puzzleTab = screen.getByRole("tab", { name: "Puzzle Editor" });
    const textTab = screen.getByRole("tab", { name: "Text Editor" });

    expect(puzzleTab).toHaveAttribute("aria-selected", "true");
    expect(textTab).toHaveAttribute("aria-selected", "false");
    expect(screen.getByRole("heading", { name: "Puzzle Editor Shell" })).toBeInTheDocument();

    fireEvent.click(textTab);

    expect(puzzleTab).toHaveAttribute("aria-selected", "false");
    expect(textTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { name: "Text Editor Shell" })).toBeInTheDocument();
  });
});
