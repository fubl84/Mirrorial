// The forms of the parts on the mirror, by the type of the part: { weather: { icon, Form, Details, summary } }.
//   icon     of lucide-react
//   Form     ({ id, path }) -> what somebody can set. `path` is "/modules/weather_1/config", so a field is
//            <TextField path={`${path}/displayName`} />
//   Details  the same as Form, for what needs a page of its own. Most have none
//   summary  (config, texts) -> one line for the list of the parts, for example "Bremen"
export const MODULES = {};
