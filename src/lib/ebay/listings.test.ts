import { describe, expect, it } from "vitest";
import { EbayApiError } from "./api";
import {
  activeListingsRequest,
  durationMs,
  getActiveListingsPage,
  parseActiveListings,
  tradingSiteId,
} from "./listings";

const reply = (inner: string, ack = "Success") =>
  `<?xml version="1.0" encoding="UTF-8"?>
<GetMyeBaySellingResponse xmlns="urn:ebay:apis:eBLBaseComponents">
  <Timestamp>2026-12-15T10:00:00.000Z</Timestamp>
  <Ack>${ack}</Ack>
  <Version>1451</Version>
  ${inner}
</GetMyeBaySellingResponse>`;

const PAGE = reply(`
  <ActiveList>
    <ItemArray>
      <Item>
        <BuyItNowPrice currencyID="AUD">0.0</BuyItNowPrice>
        <ItemID>0115566778899</ItemID>
        <ListingDetails>
          <StartTime>2026-11-02T03:04:05.000Z</StartTime>
          <ViewItemURL>https://www.ebay.com.au/itm/0115566778899</ViewItemURL>
        </ListingDetails>
        <ListingType>FixedPriceItem</ListingType>
        <Quantity>5</Quantity>
        <SellingStatus>
          <CurrentPrice currencyID="AUD">24.5</CurrentPrice>
          <QuantitySold>2</QuantitySold>
        </SellingStatus>
        <TimeLeft>P20DT1H</TimeLeft>
        <Title>Pyrex bowl &amp; lid</Title>
        <WatchCount>4</WatchCount>
        <QuantityAvailable>3</QuantityAvailable>
        <SKU>PX-1</SKU>
        <PictureDetails><GalleryURL>https://i.ebayimg.com/images/g/abc/s-l140.jpg</GalleryURL></PictureDetails>
      </Item>
      <Item>
        <ItemID>226000000001</ItemID>
        <ListingType>Chinese</ListingType>
        <Quantity>1</Quantity>
        <SellingStatus>
          <CurrentPrice currencyID="AUD">12.0</CurrentPrice>
          <BidCount>3</BidCount>
        </SellingStatus>
        <TimeLeft>P1DT2H30M45S</TimeLeft>
        <Title>Vintage camera</Title>
        <ListingDetails><ViewItemURL>javascript:alert(1)</ViewItemURL></ListingDetails>
        <PictureDetails><PictureURL>http://i.ebayimg.com/x.jpg</PictureURL><PictureURL>https://i.ebayimg.com/y.jpg</PictureURL></PictureDetails>
      </Item>
      <Item><ItemID>9</ItemID></Item>
    </ItemArray>
    <PaginationResult>
      <TotalNumberOfPages>2</TotalNumberOfPages>
      <TotalNumberOfEntries>202</TotalNumberOfEntries>
    </PaginationResult>
  </ActiveList>`);

describe("parseActiveListings", () => {
  it("reads listings and page counts", () => {
    const page = parseActiveListings(PAGE);
    expect(page.totalPages).toBe(2);
    expect(page.totalEntries).toBe(202);
    expect(page.listings).toEqual([
      {
        item_id: "0115566778899",
        title: "Pyrex bowl & lid",
        price: 24.5,
        currency: "AUD",
        quantity_available: 3,
        quantity_sold: 2,
        watchers: 4,
        bids: null,
        listing_type: "FixedPriceItem",
        started_at: "2026-11-02T03:04:05.000Z",
        // eBay's timestamp plus the time left.
        ends_at: "2027-01-04T11:00:00.000Z",
        url: "https://www.ebay.com.au/itm/0115566778899",
        image_url: "https://i.ebayimg.com/images/g/abc/s-l140.jpg",
        sku: "PX-1",
      },
      {
        item_id: "226000000001",
        title: "Vintage camera",
        price: 12,
        currency: "AUD",
        quantity_available: 1,
        quantity_sold: null,
        watchers: 0,
        bids: 3,
        listing_type: "Chinese",
        started_at: null,
        // Rounded to the minute.
        ends_at: "2026-12-16T12:31:00.000Z",
        // Only ordinary web addresses are kept.
        url: "https://www.ebay.com/itm/226000000001",
        image_url: "http://i.ebayimg.com/x.jpg",
        sku: null,
      },
    ]);
  });

  it("reads a seller with no active listings", () => {
    expect(parseActiveListings(reply(""))).toEqual({ listings: [], totalPages: 0, totalEntries: 0 });
    const single = parseActiveListings(
      reply(`<ActiveList><ItemArray><Item><ItemID>1</ItemID><Title>Only one</Title></Item></ItemArray></ActiveList>`),
    );
    expect(single.listings.map((l) => l.title)).toEqual(["Only one"]);
  });

  it("keeps going on a warning", () => {
    const page = parseActiveListings(
      reply(
        `<Errors><ShortMessage>Heads up</ShortMessage><ErrorCode>21917091</ErrorCode><SeverityCode>Warning</SeverityCode></Errors>
         <ActiveList><ItemArray><Item><ItemID>1</ItemID><Title>Lamp</Title></Item></ItemArray></ActiveList>`,
        "Warning",
      ),
    );
    expect(page.listings).toHaveLength(1);
  });

  const failure = (code: string, message: string) =>
    reply(
      `<Errors><ShortMessage>${message}</ShortMessage><LongMessage>${message}</LongMessage><ErrorCode>${code}</ErrorCode><SeverityCode>Error</SeverityCode></Errors>`,
      "Failure",
    );
  const errorFor = (xml: string) => {
    try {
      parseActiveListings(xml);
    } catch (err) {
      return err as EbayApiError;
    }
    throw new Error("no error");
  };

  it("treats a turned-down sign-in as 401, so the site refreshes it", () => {
    expect(errorFor(failure("21916984", "Invalid IAF token.")).status).toBe(401);
    expect(errorFor(failure("932", "Auth token is hard expired.")).status).toBe(401);
    expect(errorFor(failure("1", "The OAuth token is expired")).status).toBe(401);
  });

  it("explains missing permission, the call limit and other errors", () => {
    const permission = errorFor(failure("21919144", "Insufficient permissions to fulfill the request."));
    expect(permission.status).toBe(403);
    expect(permission.message).toContain("Insufficient permissions");
    expect(errorFor(failure("518", "Call usage limit has been reached.")).status).toBe(429);
    const other = errorFor(failure("10007", "Internal error to the application."));
    expect(other.status).toBe(400);
    expect(other.message).toBe("eBay said: “Internal error to the application.”");
    expect(errorFor("not xml at all <<<").message).toMatch(/wasn't data/);
  });
});

describe("durationMs", () => {
  it("reads eBay's time left", () => {
    expect(durationMs("P6DT23H59M58S")).toBe(((6 * 24 + 23) * 60 + 59) * 60_000 + 58_000);
    expect(durationMs("PT45S")).toBe(45_000);
    expect(durationMs("P2D")).toBe(2 * 86_400_000);
    expect(durationMs("PT")).toBeNull();
    expect(durationMs("soon")).toBeNull();
    expect(durationMs(undefined)).toBeNull();
  });
});

describe("getActiveListingsPage", () => {
  it("asks for one page of active listings on the seller's eBay site", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(PAGE, { status: 200 });
    }) as unknown as typeof fetch;
    const config = { hosts: { api: "https://api.ebay.com" } } as Parameters<typeof getActiveListingsPage>[0];
    const page = await getActiveListingsPage(config, "token-1", { page: 2, marketplaceId: "EBAY_AU" }, fetchImpl);
    expect(page.listings).toHaveLength(2);
    expect(seen!.url).toBe("https://api.ebay.com/ws/api.dll");
    const headers = seen!.init.headers as Record<string, string>;
    expect(headers["X-EBAY-API-CALL-NAME"]).toBe("GetMyeBaySelling");
    expect(headers["X-EBAY-API-SITEID"]).toBe("15");
    expect(headers["X-EBAY-API-IAF-TOKEN"]).toBe("token-1");
    expect(seen!.init.body).toBe(activeListingsRequest(2));
    expect(String(seen!.init.body)).toContain("<PageNumber>2</PageNumber>");
    expect(String(seen!.init.body)).toContain("<EntriesPerPage>200</EntriesPerPage>");
  });

  it("knows eBay's site numbers", () => {
    expect(tradingSiteId("EBAY_GB")).toBe("3");
    expect(tradingSiteId("EBAY_US")).toBe("0");
    expect(tradingSiteId(null)).toBe("0");
  });
});
