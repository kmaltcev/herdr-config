// Mission: agents, git, Kubernetes and Jira in one place. props().view picks what a copy shows.
//   data    the collector (0px block)          side    the sidebar list
//   top     the bar over the panes             pane    a pane's header
//   nav     the links above the list
//   board   every agent as a card
//   jira    tickets, filtered and searched     ticket  one ticket (dialog: { key })
import { View, div } from "gpui-kit";
import { props } from "herdr";
import { Data } from "./data.js";
import { Pane } from "./pane.js";
import { Top } from "./top.js";
import { Board } from "./board.js";
import { Jira } from "./jira-list.js";
import { Ticket } from "./jira.js";
import { Side } from "./side.js";
import { Nav } from "./nav.js";

const VIEWS = { data: Data, pane: Pane, top: Top, nav: Nav, board: Board, jira: Jira, ticket: Ticket };

export default class Mission extends Side {
  init(given, cx) {
    const p = given ?? props() ?? {}, Part = VIEWS[p.view ?? (p.pane ? "pane" : "board")];
    if (!Part) return super.init(given, cx);
    this.part = new Part();
    this.part.init?.(p, cx);
  }
  close(cx) { return this.part?.close?.(cx); }
  render(cx) { return this.part ? this.part.render(cx) : super.render(cx); }
}
